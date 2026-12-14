require 'open3'
require 'json'

module PullRequests
  extend self
  URL = %r{https://github\.com/([\w.-]+/[\w.-]+)/pull/([1-9]\d{0,9})\b}i
  NUMBER = /\b(?:pr|pull request)\s*#?([1-9]\d{0,9})\b/i

  def remotes(cwd)
    out,_,s=Open3.capture3('/usr/bin/git','-C',cwd,'remote','-v')
    return {} unless s.success?
    out.scan(%r{^(\S+)\s+\S*?(?:@|//)github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?\s+\(fetch\)$}i).to_h
  end

  def reference(text, repos, numbered)
    return unless text.is_a?(String) && !text.lstrip.start_with?('<','# AGENTS.md')
    urls=text.scan(URL).uniq
    numbers=text.scan(NUMBER).flatten.uniq
    return unless (urls.map(&:last)+numbers).uniq.one?
    if urls.one?
      repo=repos.values.find{|name|name.casecmp?(urls.first.first)}
      id=urls.first.last
    elsif urls.empty? && numbered
      repo=repos['origin'] || (repos.values.first if repos.values.uniq.one?)
      id=numbers.first
    end
    "https://github.com/#{repo}/pull/#{id}" if repo && id
  end

  def collect(j, repos, entry)
    return if j['isSidechain'] || j['isMeta'] || j['isCompactSummary']
    d=j['payload'] || {}
    # Ignore automatic pr-link records. Claude can pick those up from a shared checkout.
    case j['type']
    when 'user'
      text=j.dig('message','content')
      user=true
    when 'assistant'
      return unless j.dig('message','stop_reason')=='end_turn'
      text=blocks(j.dig('message','content'),'text')
    when 'event_msg'
      user=d['type']=='user_message'
      text=user ? d['message'] : d['last_agent_message'] if user || d['type']=='task_complete'
    when 'response_item'
      return unless d['type']=='message'
      user=d['role']=='user'
      text=blocks(d['content'],'input_text') if user
      text=blocks(d['content'],'output_text') if d['role']=='assistant' && d['phase']=='final_answer'
    end
    link=reference(text,repos,user)
    entry['explicit']=link if link
  end

  def blocks(content,kind)
    return unless content.is_a?(Array)
    content.select{|b|b.is_a?(Hash) && b['type']==kind}.map{|b|b['text']}.join("\n")
  end

  # Keep offsets and PR links only. A long session's PR may be far outside its recent tail.
  def scan(path,repos,entry)
    return if repos.empty?
    File.open(path,'rb') do |f|
      identity=[f.stat.ino,repos]
      entry.replace('source'=>identity,'offset'=>0) if entry['source']!=identity || entry['offset']>f.size
      f.seek(entry['offset'])
      f.each_line do |line|
        break unless line.end_with?("\n")
        entry['offset']=f.pos
        next unless line.match?(%r{/pull/|\b(?:pr|pull request)\s*#?\d}i)
        j=JSON.parse(line) rescue next
        collect(j,repos,entry) if j.is_a?(Hash)
      end
    end
    entry['explicit']
  end
end
