require 'minitest/autorun'
require 'tempfile'
require_relative 'tasks'

class TasksTest < Minitest::Test
  def test_names
    assert_equal 'CORE-42 · Repair menu', Tasks.name('Repair menu',nil,'fix/CORE-42-tabs')
    assert_equal 'Fix issue #654', Tasks.name('Codex','Can you fix issue https://github.com/test/app/issues/654?',nil)
    assert_equal 'Sidebar tabs', Tasks.name(nil,'<environment_context>', 'feat/sidebar-tabs')
    assert_nil Tasks.name(nil,'password=private','main')
    assert_nil Tasks.name(nil,'/status','main')
  end
  def card(rows, state='done')
    Tempfile.create do |f|
      rows.each{|r| f.puts JSON.generate({timestamp:'2026-01-01T00:00:00Z'}.merge(r))}
      f.flush
      Tasks.card(f.path,{},state,Time.utc(2026,1,1).to_i*1000)
    end
  end
  def test_claude
    rows=[{type:'user',message:{content:'Please restore tabs'}},
      {type:'assistant',message:{stop_reason:'end_turn',content:[{type:'text',text:"**Done**\nReopened all tabs.\npassword=private"}]}},
      {type:'assistant',isSidechain:true,message:{stop_reason:'end_turn',content:[{type:'text',text:'Other agent'}]}}]
    assert_equal({name:'Restore tabs',summary:'Reopened all tabs.'},card(rows))
    refute card(rows,'working')[:summary]
  end
  def test_codex
    rows=[{type:'event_msg',payload:{type:'user_message',message:'Fix history routing'}},
          {type:'response_item',payload:{role:'assistant',phase:'commentary',content:[{type:'output_text',text:'Checking'}]}}]
    assert_equal({name:'Fix history routing'},card(rows))
    rows << {type:'event_msg',payload:{type:'task_complete',last_agent_message:"Fixed routing.\nTests passed."}}
    assert_equal 'Fixed routing. Tests passed.',card(rows)[:summary]
    rows << {type:'event_msg',payload:{type:'turn_aborted'}}
    refute card(rows)[:summary]
    rows.last[:payload]={type:'user_message',message:'Another request'}
    refute card(rows)[:summary]
    rows.pop
    rows.last[:timestamp]='2025-01-01T00:00:00Z'
    refute card(rows)[:summary]
  end
  def test_unicode_in_a_desktop_app_without_a_utf8_locale
    previous = Encoding.default_external
    Encoding.default_external = Encoding::US_ASCII
    rows = [{type:'event_msg',payload:{type:'task_complete',last_agent_message:"Fixed café labels ✓"}}]
    assert_equal "Fixed café labels ✓",card(rows)[:summary]
  ensure
    Encoding.default_external = previous
  end
end

class ClearedSessionTest < Minitest::Test
  def setup
    @home=ENV['HOME']
    ENV['HOME']=@dir=Dir.mktmpdir
    @id='00000000-1111-4222-8333-000000000000'
    @t={'address'=>'t1','state'=>'live','status'=>{'app'=>'codex','state'=>'working'},
        'foreground'=>{'pid'=>42,'argv'=>['codex','resume',@id]}}
    @file=".codex/sessions/2026/12/15/rollout-test-#{@id}.jsonl"
  end
  def teardown
    ENV['HOME']=@home
    FileUtils.remove_entry_secure(@dir)
  end
  def write(path,*rows)
    file=File.join(@dir,path)
    FileUtils.mkdir_p(File.dirname(file))
    File.write(file,rows.map(&:to_json).join("\n")+"\n")
  end
  def label
    write('.local/state/herdr-core/default/terminals.json',{terminals:{slot:@t}})
    Tasks.read.fetch('t1')[:name]
  end
  def test_codex_uses_latest_matching_thread_name_before_history_is_opened
    write(@file,{type:'session_meta',payload:{git:{branch:'test/mobile-start-page-scroll'}}})
    write('.codex/session_index.jsonl',{id:@id,thread_name:'First name'},
          {id:@id,thread_name:'Assess tool utility'},{id:'other',thread_name:'Unrelated thread'})
    assert_equal 'Assess tool utility',label
  end
  def test_codex_pre_title_prompt_after_clear
    meta={type:'session_meta',payload:{git:{branch:'test/mobile-start-page-scroll'}}}
    prompt=lambda{|s|{type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:s}]}}}
    write(@file,meta,prompt.call('/clear'))
    assert_nil label, 'An empty session must not inherit its branch as a task'
    write(@file,meta,prompt.call('# AGENTS.md instructions'),prompt.call('/clear'),prompt.call('Please inspect caching'))
    assert_equal 'Inspect caching',label
  end
  def test_claude_uses_current_session_name_while_working
    @t['status']['app']='claude-code'
    write('.claude/sessions/42.json',{pid:42,sessionId:@id,name:'Investigate checkout',nameSource:'auto'})
    write(".claude/projects/store/#{@id}.jsonl",{type:'user',message:{content:'<command-name>/clear</command-name>'}},
      {type:'user',message:{content:'Look at the failing test'}})
    assert_equal 'Investigate checkout',label
    new_id='00000000-1111-4222-8333-000000000001'
    write('.claude/sessions/42.json',{pid:42,sessionId:new_id})
    clear={type:'user',message:{content:'<command-name>/clear</command-name>'}}
    write(".claude/projects/store/#{new_id}.jsonl",clear)
    assert_nil label
    write(".claude/projects/store/#{new_id}.jsonl",clear,{type:'user',message:{content:'Please trace refunds'}})
    assert_equal 'Trace refunds',label
  end
end
