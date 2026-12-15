require "time"
require_relative 'transcript'
require_relative 'pull_requests'

# Read only the matched live session. Never infer the owner from a shared checkout.
module Tasks
  extend self

  def clean(text, limit)
    return unless text.is_a?(String)
    text = text.scrub.gsub(/\[([^\]]+)\]\([^)]+\)/, '\1').gsub(%r{https?://\S+}, ' ')
      .gsub(/[\x00-\x1f]+|[*\x60]+/, ' ').strip.gsub(/\s+/, ' ')
    return if text.empty? || text.match?(/<[^>]+>|(?:password|secret|token|api[_-]?key)\s*[:=]|[A-Za-z0-9_=-]{32,}/i)
    text.size > limit ? text[0,limit-1].sub(/\s+\S*\z/,'') + '…' : text
  end

  def name(title, request, branch)
    request = request.to_s.gsub(%r{https?://github\.com/[^/]+/[^/]+/(?:issues|pull)/(\d+)}, '#\1')
    request = nil if request.match?(%r{\A\s*(?:[</]|# AGENTS\.md|yes\b|ok\b|continue\b|thanks\b)}i)
    issue = [title, request, branch].compact.join(' ')[/(?:#\d{1,8}\b|\b[A-Z][A-Z0-9]{1,9}-\d+\b)/]
    label = [title, request].map do |v|
      text = clean(v, 90)
      next if !text || text.match?(/\A(?:codex|claude(?: code)?|new (?:chat|session)|working|idle)\z/i)
      text.sub(/\A(?:can (?:you|we)|could you|please)\s+/i,'').sub(/[.?]\z/,'')
    end.compact.first
    if !label && branch && !%w[main master develop dev HEAD].include?(branch)
      label = branch.sub(%r{\A(?:feat(?:ure)?|fix|chore|bugfix)/},'').tr('_/-','   ')
    end
    return unless label
    label = "#{issue} · #{label}" if issue && !label.include?(issue)
    clean(label.sub(/\A[[:lower:]]/){|c| c.upcase}, 56)
  end

  def summary(text)
    return unless text.is_a?(String)
    lines = text.gsub(/\x60{3}.*?(?:\x60{3}|\z)/m,'').lines.map do |line|
      clean(line.strip.sub(/\A(?:[-*#>]+|\d+\.)\s+/,''), 260)
    end.compact.reject { |line| line.match?(/\A(?:summary|changes|done|completed|what changed)[.!:]?\z/i) }
    clean(lines.first(4).join(' '), 260)
  end

  def card(path, meta, state, since, live_title=nil)
    # Most sessions are already indexed by History. Bound I/O even on long threads.
    title, request, branch = meta.values_at('title','short','branch')
    reply = nil
    File.open(path, 'rb') do |f|
      if !request && !title
        until f.eof? || f.pos >= 256*1024
          line = f.gets(256*1024)
          break unless line.end_with?("\n")
          j = JSON.parse(line) rescue next
          next if j['isMeta'] || j['isSidechain']
          d = j['payload'] || {}
          branch ||= j['gitBranch'] || d.dig('git','branch')
          text = j['type']=='user' ? j.dig('message','content') : nil
          text = d['message'] if d['type']=='user_message'
          if j['type']=='response_item' && d['type']=='message' && d['role']=='user'
            text=PullRequests.blocks(d['content'],'input_text')
          end
          next unless text.is_a?(String) && !text.strip.empty? && !text.match?(%r{\A\s*(?:[</]|# AGENTS\.md)})
          request = text.lines.first
          break
        end
      end
      if %w[done idle].include?(state)
        f.seek([f.size-1024*1024,0].max)
        f.gets if f.pos > 0
        f.each_line do |line|
          next unless line.match?(/end_turn|task_complete|final_answer|ai-title|custom-title|turn_aborted|user_message|"type":"user"/)
          j = JSON.parse(line) rescue next
          next if j['isMeta'] || j['isSidechain']
          if %w[ai-title custom-title].include?(j['type'])
            title = j['customTitle'] || j['aiTitle'] || title
            next
          end
          d = j['payload'] || {}
          if (j['type']=='event_msg' && %w[turn_aborted user_message].include?(d['type'])) ||
              (j['type']=='user' && j.dig('message','content').is_a?(String) && !j.dig('message','content').start_with?('<'))
            reply = nil
            next
          end
          at = Time.iso8601(j['timestamp'].to_s) rescue next
          next if since && (at.to_f - since/1000.0).abs > 180
          if j['type']=='assistant' && j.dig('message','stop_reason')=='end_turn'
            reply = j.dig('message','content').select{|v|v['type']=='text'}.map{|v|v['text']}.join("\n")
          elsif j['type']=='event_msg' && d['type']=='task_complete'
            reply = d['last_agent_message'] || reply
          elsif j['type']=='response_item' && d['role']=='assistant' && d['phase']=='final_answer'
            reply = d['content'].select{|v|v['type']=='output_text'}.map{|v|v['text']}.join("\n")
          end
        end
      end
    end
    # /clear can leave the same process on an unrelated branch.
    title=clean(live_title,90) || title
    {name:name(title,request,(title || request) && branch), summary:summary(reply)}.compact
  end

  def read
    state = JSON.parse(File.read(File.expand_path('~/.local/state/herdr-core/default/terminals.json')))
    cache = File.expand_path('../../../data/herdr-sessions/index.json',__dir__)
    index = JSON.parse(File.read(cache))['sessions'] rescue {}
    pr_cache = File.expand_path('../../../data/herdr-agent-desk/pr-links.json',__dir__)
    previous = JSON.parse(File.read(pr_cache)) rescue {}
    previous = {} unless previous.is_a?(Hash)
    titles=Transcript.codex_titles
    links, remotes = {}, {}
    cards = state.fetch('terminals').values.each_with_object({}) do |t,out|
      next unless t['state']=='live' && %w[codex claude-code].include?(t.dig('status','app'))
      file,live_title = Transcript.session(t,titles)
      next unless file
      meta = index[file] || {}
      item = out[t['address']] = card(file,meta,t.dig('status','state'),t['status_ms'],live_title)
      cwd = t.dig('foreground','cwd')
      next unless cwd && File.directory?(cwd)
      repos = remotes[cwd] ||= PullRequests.remotes(cwd)
      key = File.basename(file)
      entry = links[key] = previous.fetch(key,{}).dup
      url = PullRequests.scan(file,repos,entry) || PullRequests.reference(meta['title'],repos,true)
      item[:pr] = {pid:t.dig('foreground','pid'),url:url} if url
    rescue SystemCallError, ArgumentError, TypeError, NoMethodError
      next
    end
    return cards if links==previous || !File.directory?(File.dirname(pr_cache))
    begin
      tmp = pr_cache+".#{Process.pid}"
      File.write(tmp,JSON.generate(links),mode:'w',perm:0600)
      File.rename(tmp,pr_cache)
    rescue SystemCallError
      # A cache write failure must not hide agent names and summaries.
    end
    cards
  end
end

puts JSON.generate(Tasks.read) if __FILE__ == $0
