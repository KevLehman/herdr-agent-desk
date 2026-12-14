require 'json'

module Transcript
  extend self
  UUID = /\A[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\z/i

  def transcript(t)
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
    Dir.glob(File.expand_path(pattern)).first if UUID.match?(id.to_s)
  rescue SystemCallError, JSON::ParserError
    nil
  end
end
