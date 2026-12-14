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
