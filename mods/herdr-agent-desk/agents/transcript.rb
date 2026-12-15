require 'json'

module Transcript
  extend self
  UUID = /\A[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\z/i

  # Like History, read the recent thread names once per batch, newest entry wins.
  def codex_titles
    titles={}
    File.open(File.expand_path('~/.codex/session_index.jsonl'),'rb') do |f|
      f.seek([f.size-1_000_000,0].max)
      f.each_line do |line|
        row=JSON.parse(line) rescue next
        next unless row.is_a?(Hash) && row['thread_name'].is_a?(String)
        titles[row['id']]=row['thread_name'] unless row['thread_name'].strip.empty?
      end
    end
    titles
  rescue SystemCallError
    {}
  end

  def session(t,codex_titles)
    pid = t.dig('foreground','pid')
    return unless pid.is_a?(Integer)
    if t.dig('status','app') == 'claude-code'
      session = JSON.parse(File.read(File.expand_path("~/.claude/sessions/#{pid}.json")))
      id = session['sessionId'] if session['pid'] == pid
      pattern = "~/.claude/projects/*/#{id}.jsonl"
    else
      records = t.dig('resume','words').to_h.values.map { |v| v['record'] }.compact
      record = records.detect do |r|
        !r['gone_since'] && File.basename(r.dig('argv',0).to_s) == 'codex' &&
          ([r['owner']] + Array(r['ancestors'])).compact.any? { |p| p['pid'] == pid }
      end
      args = (record || t['foreground'])['argv'] || []
      index = args.index('resume')
      id = args[index+1] if index
      pattern = "~/.codex/sessions/*/*/*/*-#{id}.jsonl"
    end
    return unless UUID.match?(id.to_s)
    title=session ? session['name'] : codex_titles[id]
    [Dir.glob(File.expand_path(pattern)).first,title]
  rescue SystemCallError, JSON::ParserError
    nil
  end
end
