require 'json'
require 'time'

UUID = /\A[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\z/i

def json(path)
  JSON.parse(File.read(File.expand_path(path)))
rescue SystemCallError, JSON::ParserError
  {}
end

# Read only the recent end of a session. No transcript text leaves this process.
def latest(pattern,marker)
  file = Dir.glob(File.expand_path(pattern)).first
  return {} unless file
  File.open(file) do |f|
    if f.size > 2**21
      f.seek(-(2**21), IO::SEEK_END)
      f.gets
    end
    f.readlines.reverse_each do |line|
      next unless line.include?(marker)
      item = JSON.parse(line)
      result = yield item
      return result if result
    rescue JSON::ParserError, ArgumentError
      next
    end
  end
  {}
end

def codex(t,pid)
  records = t.dig('resume','words').to_h.values.map{|w|w['record']}.compact
  current = records.detect do |r|
    !r['gone_since'] && File.basename(r.dig('argv',0).to_s)=='codex' &&
      ([r['owner']] + Array(r['ancestors'])).compact.any?{|p|p['pid']==pid}
  end
  argv = (current || t['foreground'])['argv'] || []
  i = argv.index('resume')
  id = argv[i+1] if i
  return {} unless UUID.match?(id.to_s)
  latest("~/.codex/sessions/*/*/*/*-#{id}.jsonl",'"token_count"') do |j|
    d = j['payload']
    next unless j['type']=='event_msg' && d['type']=='token_count'
    used = d.dig('info','last_token_usage','total_tokens')
    cap = d.dig('info','model_context_window')
    row = {'at'=>Time.iso8601(j['timestamp']).to_i,'capacity'=>cap,'tokens'=>used}
    row['context'] = 100.0*used/cap if used.is_a?(Numeric) && cap.to_i>0
    limits = d['rate_limits'] || {}
    if [nil,'codex'].include?(limits['limit_id'])
      [limits['primary'],limits['secondary']].compact.each do |window|
        k = {300=>'five',10080=>'week'}[window['window_minutes']]
        next unless k
        row[k] = window['used_percent']
        row[k+'Reset'] = window['resets_at']
      end
    end
    row
  end
end

def claude(addr,pid)
  session = json("~/.claude/sessions/#{pid}.json")
  id = session['sessionId']
  return {} unless session['pid']==pid && UUID.match?(id.to_s)
  path = File.expand_path("data/herdr-agent-desk/#{addr}.json",ENV.fetch("HERDR_APP_HOME",File.expand_path("~/.config/herdr-app")))
  snap = json(path)
  if snap['session']==id
    return snap.slice('context','capacity','five','week','fiveReset','weekReset').merge('at'=>File.mtime(path).to_i)
  end
  # An idle session may predate the collector. Its last input is known, its limit isn't.
  latest("~/.claude/projects/*/#{id}.jsonl",'"usage"') do |j|
    usage = j.dig('message','usage') if j['type']=='assistant'
    next unless usage && usage['input_tokens']
    tokens = %w[input_tokens cache_creation_input_tokens cache_read_input_tokens].sum{|k|usage[k].to_i}
    {'input'=>tokens,'at'=>Time.iso8601(j['timestamp']).to_i}
  end
end

rows = {}
json('~/.local/state/herdr-core/default/terminals.json').fetch('terminals').each_value do |t|
  addr = t['address']
  pid = t.dig('foreground','pid')
  app = t.dig('status','app')
  next unless t['state']=='live' && %w[claude-code codex].include?(app) && pid.is_a?(Integer)
  next unless /\At[1-9][0-9bcdfghjkmnpqrstvwxyz]*\z/.match?(addr.to_s)
  row = app=='codex' ? codex(t,pid) : claude(addr,pid)
  %w[five week].each do |key|
    reset = row[key+'Reset']
    expires = reset || row.fetch('at',0) + (key=='five' ? 18000 : 604800)
    row.delete(key) if expires.to_i <= Time.now.to_i
  end
  rows[addr] = row.merge('pid'=>pid)
rescue SystemCallError, TypeError, ArgumentError
  next
end
puts JSON.generate(rows)
