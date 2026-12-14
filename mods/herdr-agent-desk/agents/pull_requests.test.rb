require 'minitest/autorun'
require 'tempfile'
require_relative 'pull_requests'

class PullRequestsTest < Minitest::Test
  REPOS={'origin'=>'team/app'}
  BASE='https://github.com/team/app/pull/'
  def setup
    @file=Tempfile.new('transcript')
    @cache={}
  end
  def teardown
    @file.close!
  end
  def scan(*events)
    events.each{|event|@file.puts(JSON.generate(event))}
    @file.flush
    PullRequests.scan(@file.path,REPOS,@cache)
  end
  def test_claude_final_answer_beats_shared_automatic_links
    assert_nil scan({type:'pr-link',prUrl:BASE+'31'})
    assert_nil scan({type:'pr-link',prUrl:BASE+'43'})
    answer={type:'assistant',message:{stop_reason:'end_turn',content:[{type:'text',text:"Fixed [PR](#{BASE}38/files)."}]}}
    assert_equal BASE+'38',scan(answer,{type:'pr-link',prUrl:BASE+'43'})
    assert_equal BASE+'38',scan({type:'user',message:{content:'Review PR #55'},isCompactSummary:true})
    refute_match(/Fixed/,@cache.to_json)
  end
  def test_codex_handles_long_running_sessions_and_new_requests
    assert_equal BASE+'8',scan({type:'event_msg',payload:{type:'user_message',message:'Review PR #8'}})
    assert_equal BASE+'8',scan({type:'response_item',payload:{role:'assistant',type:'message',phase:'commentary',
      content:[{type:'output_text',text:BASE+'91'}]}},{type:'tool_result',body:'x'*1_100_000})
    assert_equal BASE+'42',scan({type:'event_msg',payload:{type:'task_complete',last_agent_message:BASE+'42'}})
    assert_equal BASE+'42',scan({type:'event_msg',payload:{type:'task_complete',last_agent_message:'Example PR #4'}})
    assert_equal BASE+'12',scan({type:'user',message:{content:"Can you check #{BASE}12?"}})
    @file.rewind;@file.truncate(0)
    assert_nil scan({type:'user',message:{content:'Fix issue #80'}})
  end
  def test_unrelated_links_are_not_session_assignments
    [BASE+'1 and '+BASE+'2','https://github.com/someone/else/pull/5','issue #12',
     'https://github.com/team/app/issues/72','<system>PR #7','Fix #32'].each do |input|
      assert_nil PullRequests.reference(input,REPOS,true)
    end
    assert_nil scan({type:'user',isSidechain:true,message:{content:BASE+'44'}},
      {type:'user',message:{content:[{type:'tool_result',text:BASE+'55'}]}})
  end
end
