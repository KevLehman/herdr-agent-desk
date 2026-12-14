require 'minitest/autorun'
require 'tmpdir'
require 'fileutils'
require 'json'
require 'open3'

class UsageTest < Minitest::Test
  def test_live_context_and_latest_limits
    Dir.mktmpdir do |dir|
      write = lambda do |path,*items|
        file=File.join(dir,path)
        FileUtils.mkdir_p(File.dirname(file))
        File.write(file,items.map{|i|JSON.generate(i)}.join("\n")+"\n")
      end
      id='01234567-1234-1234-1234-123456789abc'
      record={owner:{pid:2},ancestors:[{pid:1}],argv:['/bin/codex','resume',id]}
      codex={address:'t1x',state:'live',status:{app:'codex'},foreground:{pid:1},resume:{words:{x:{record:record}}}}
      claude={address:'t1n',state:'live',status:{app:'claude-code'},foreground:{pid:4}}
      write.call('.local/state/herdr-core/default/terminals.json',terminals:{a:codex,b:claude,c:codex.merge(address:'t2',state:'exited')})
      now=Time.now.to_i
      event={type:'event_msg',timestamp:Time.at(now).utc.strftime('%FT%TZ'),payload:{type:'token_count',info:{model_context_window:200000,last_token_usage:{total_tokens:50000}},rate_limits:{
        limit_id:'codex',primary:{window_minutes:10080,used_percent:7,resets_at:now+4800}}}}
      write.call(".codex/sessions/2026/12/13/rollout-test-#{id}.jsonl",event,{type:'response_item',payload:{text:'secret'}})
      write.call('.claude/sessions/4.json',pid:4,sessionId:id)
      snap={session:id,context:77,capacity:1000000,used:300000,five:0,fiveReset:now+500,week:92,weekReset:now-1}
      write.call('.config/herdr-app/data/herdr-agent-desk/t1n.json',snap)
      read=lambda do
        out,err,ok=Open3.capture3({'HOME'=>dir,'HERDR_APP_HOME'=>nil},RbConfig.ruby,File.join(__dir__,'read.rb'))
        assert ok.success?,err
        refute_includes out,'secret'
        JSON.parse(out)
      end
      data=read.call
      assert_equal %w[t1n t1x],data.keys.sort
      assert_equal 25,data['t1x']['context']
      assert_nil data['t1x']['five']
      assert_equal 7,data['t1x']['week']
      assert_equal now+4800,data['t1x']['weekReset']
      assert_equal 77,data['t1n']['context']
      assert_equal 0,data['t1n']['five']
      assert_nil data['t1n']['week']
      write.call('.config/herdr-app/data/herdr-agent-desk/t1n.json',snap.merge(session:'previous'))
      assert_nil read.call.dig('t1n','context')
    end
  end
end
