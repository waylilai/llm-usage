(async () => {
  const results = [], errors = [];
  window.addEventListener('error', e => errors.push(e.message));
  const $ = id => document.getElementById(id);
  const pause = () => new Promise(resolve => setTimeout(resolve, 40));
  async function wait(test, label) { for (let i = 0; i < 200; i++) { if (test()) { results.push(label); return; } await pause(); } throw new Error(label + ' timed out: ' + $('pmFeedback')?.textContent); }
  function click(selector) { const b = document.querySelector(selector); if (!b) throw new Error('Missing ' + selector); b.click(); }
  async function send(text) { $('pmInput').value = text; $('pmCompose').requestSubmit(); await wait(() => !$('pmSend').disabled, 'message sent'); }
  async function saveProposal() { click('[data-proposal]'); await wait(() => !$('pmEditor').hidden, 'proposal editor opens'); $('pmEditForm').requestSubmit(); await wait(() => $('pmEditor').hidden, 'proposal persists'); }
  try {
    await wait(() => document.querySelector('.pm-thread'), 'conversation bootstraps');
    await send('明天下午3點開會1小時'); await wait(() => document.querySelector('[data-proposal]'), 'local rule creates event draft'); await saveProposal();
    click('[data-tab="items"]'); await wait(() => document.querySelector('.pm-card')?.textContent.includes('開會'), 'saved event appears in inbox');
    click('[data-tab="chat"]'); await send('待決策：週末活動 | 爬山 | 看電影'); await wait(() => document.querySelector('[data-proposal]'), 'decision draft appears'); await saveProposal();
    click('[data-tab="items"]'); await wait(() => document.querySelector('[data-answer]'), 'decision options render'); click('[data-option]'); click('[data-answer-send]');
    await wait(() => $('pmFeedback').textContent.includes('決定已記錄'), 'decision answer recorded');
    click('[data-tab="history"]'); await wait(() => $('pmView').textContent.includes('決策'), 'decision has audit history');
    click('[data-tab="chat"]'); await send('記錄：<img src=x onerror="window.pmInjected=true">'); await wait(() => document.querySelector('[data-proposal]'), 'literal note creates draft'); await saveProposal();
    if (window.pmInjected || document.querySelector('.pm-message img')) throw new Error('User content executed as markup'); results.push('user text stays plain text');
    if (errors.length) throw new Error(errors.join('\n'));
    const result = document.createElement('pre'); result.id = 'pm-smoke-result'; result.textContent = 'PASS\n' + results.join('\n'); document.body.append(result); document.title = 'PM_SMOKE_PASS';
  } catch (e) { const result = document.createElement('pre'); result.id = 'pm-smoke-result'; result.textContent = 'FAIL\n' + e.stack; document.body.append(result); document.title = 'PM_SMOKE_FAIL'; }
})();
