const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const J=require('../json-diff.js');
const C=require('../csv.js');
const RubricConverter=require('../rubric-converter.js');
const source=fs.readFileSync(require.resolve('../compare.js'),'utf8');
function harness() {
  const nodes=new Map(), timers=new Map(), downloads=[], errors=[];let timerId=0, blob;
  const makeNode=(tag="",cls="",text="")=>({
    tagName:tag.toUpperCase(),className:cls,textContent:text,value:"",hidden:true,dataset:{},children:[],
    classList:{toggle(){},add(){},remove(){}},setAttribute(){},addEventListener(){},focus(){},
    append(...children){this.children.push(...children);},replaceChildren(){this.children=[];},
    querySelector(){return this.children.find(n=>n.tagName==="TEXTAREA"||n.tagName==="INPUT")||null;},
    showModal(){this.open=true;},close(){this.open=false;}
  });
  const $=id=>{
    if(!nodes.has(id))nodes.set(id,makeNode());
    return nodes.get(id);
  };
  const context=vm.createContext({$: $,RubricJSONDiff:J,C,RubricConverter,downloadText(text,name,format){downloads.push({name,blob:new Blob([text],{type:(format==="csv"?"text/csv":"application/json")+";charset=utf-8"})});},window:{addEventListener(){}},state:{},error(message){if(message)errors.push(message);},confirm:()=>true,
    Blob,URL:{createObjectURL(value){blob=value;return 'blob:test';},revokeObjectURL(){}},document:{body:{append(){}}},
    el:makeNode,
    setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);}});
  vm.runInContext(source+'\nrenderComparison=()=>{$("diff-review").hidden=!comparison.model;updateProgress();};',context);
  const run=code=>vm.runInContext(code,context);
  const flush=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}};
  const paste=(side,text)=>{$(side+'-paste').value=text;$(side+'-paste').oninput();};
  return {$,run,flush,paste,downloads,errors};
}
const raw=(title,q='Q')=>JSON.stringify([{id:'a',title,questionText:q}]);
test('pasting both sides compares automatically, without a load button',()=>{
  const h=harness();
  h.paste('before',raw('Old'));h.paste('after',raw('New'));
  assert.equal(h.$('merge-download').disabled,true);
  assert.equal(h.$('merge-csv-download').disabled,true);
  h.flush();
  assert.equal(h.run('comparison.model.changes.length'),1);
  assert.equal(h.$('before-name').dataset.state,'ready');
  assert.equal(h.$('after-name').dataset.state,'ready');
  assert.equal(h.$('merge-download').disabled,false);
  assert.equal(h.$('merge-csv-download').disabled,false);
  assert.equal(h.$('diff-export-default').hidden,false);
  h.$('keep-all-after').onclick();
  assert.equal(h.$('merge-download').disabled,false);
  assert.equal(h.$('merge-csv-download').disabled,false);
  assert.equal(h.$('diff-export-default').hidden,true);
});
test('invalid drafts block stale exports and retain unaffected choices after correction',()=>{
  const h=harness();
  h.paste('before',raw('Old','A'));h.paste('after',raw('New','B'));h.flush();
  h.$('keep-all-after').onclick();
  h.paste('after','{');
  assert.equal(h.$('merge-download').disabled,true);
  assert.equal(h.$('merge-csv-download').disabled,true);
  h.flush();
  assert.equal(h.$('after-name').dataset.state,'invalid');
  assert.equal(h.run('comparison.choices.size'),2);
  h.paste('after',raw('New','C'));h.flush();
  assert.equal(h.run('comparison.choices.size'),1);
  assert.equal(h.run('comparison.model.changes.length'),2);
  assert.equal(h.$('merge-download').disabled,false);
  assert.equal(h.$('merge-csv-download').disabled,false);
});
test('both export buttons support zero and partial approvals without resolving pending choices',async()=>{
  const h=harness();
  h.$('compare-mode').onclick();
  assert.equal(h.$('merge-csv-download').hidden,false);
  h.paste('before',raw('Old','A'));h.paste('after',raw('New','B'));h.flush();
  h.$('merge-csv-download').onclick();h.$('merge-download').onclick();
  assert.deepEqual(C.readRubric(await h.downloads[0].blob.text()).groups[0].rows[0].slice(0,3),['a','Old','A']);
  assert.deepEqual(JSON.parse(await h.downloads[1].blob.text()),[{id:'a',title:'Old',questionText:'A'}]);
  assert.equal(h.run('comparison.choices.size'),0);
  h.run('selectChoices([comparison.model.changes.find(r=>r.key==="questionText")],"after")');
  h.$('merge-csv-download').onclick();h.$('merge-download').onclick();
  assert.deepEqual(h.downloads.map(d=>d.name),['after-merged.csv','after-merged.json','after-merged.csv','after-merged.json']);
  assert.equal(h.downloads[2].blob.type,'text/csv;charset=utf-8');
  const doc=C.readRubric(await h.downloads[2].blob.text());
  assert.deepEqual(doc.groups[0].rows[0].slice(0,3),['a','Old','B']);
  assert.deepEqual(JSON.parse(await h.downloads[3].blob.text()),[{id:'a',title:'Old',questionText:'B'}]);
  assert.equal(h.run('comparison.choices.size'),1);
  assert.equal(h.$('diff-progress').textContent,'1 of 2 changes resolved');
  h.paste('after','{');
  h.$('merge-csv-download').onclick();
  assert.equal(h.downloads.length,4);
  h.$('csv-mode').onclick();
  assert.equal(h.$('merge-csv-download').hidden,true);
});
test('clearing or switching JSON structures does not export the outdated comparison',()=>{
  const h=harness();
  h.paste('before',raw('Old'));h.paste('after',raw('New'));h.flush();
  h.$('keep-all-after').onclick();
  h.$('after-clear').onclick();
  assert.equal(h.$('merge-download').disabled,true);
  h.paste('after',JSON.stringify({criteria:[{id:'a',title:'New'}]}));h.flush();
  assert.equal(h.run('comparison.stale'),true);
  h.paste('before',JSON.stringify({criteria:[{id:'a',title:'Old'}]}));h.flush();
  assert.equal(h.run('comparison.stale'),false);
  h.$('reset-comparison').onclick();
  assert.equal(h.run('comparison.model'),null);
  assert.equal(h.$('after-paste').value,'');
  assert.equal(h.$('merge-download').disabled,true);
});
test('upload populates editable JSON and a newer paste wins over an in-flight read',async()=>{
  const h=harness();
  h.run('loadJSON("before",{name:"before-upload.json",text:()=>Promise.resolve(\'[{"id":"a","title":"Old"}]\')})');
  await Promise.resolve();h.flush();
  assert.equal(h.$('before-name').dataset.state,'ready');
  assert.equal(JSON.parse(h.$('before-paste').value)[0].title,'Old');
  // A delayed file is superseded by the user's newer pasted text.
  // Initiate a read via the same UI used for file uploads.
  h.run('loadJSON("after",{name:"late.json",text:()=>new Promise(resolve=>{globalThis.finishRead=resolve;})})');
  h.paste('after',raw('Pasted'));h.flush();
  h.run('finishRead(\'[{"id":"a","title":"Late"}]\')');
  await Promise.resolve();h.flush();
  assert.equal(JSON.parse(h.$('after-paste').value)[0].title,'Pasted');
  assert.equal(h.run('comparison.model.after.data[0].title'),'Pasted');
});
test('custom edits survive bulk approvals, include unchanged fields, and export to JSON and CSV',async()=>{
  const h=harness();
  h.paste('before',raw('Old','Same'));h.paste('after',raw('New','Same'));h.flush();
  h.$('keep-all-after').onclick();
  h.run('saveCustomChoice(comparison.model.changes.find(r=>r.key==="title"),"My title")');
  h.run('saveCustomChoice(comparison.model.groups.find(g=>g.id==="a").rows.find(r=>r.key==="questionText"),"My question")');
  h.$('keep-all-after').onclick();
  assert.equal(h.$('diff-progress').textContent,'1 of 1 changes resolved · 2 custom edits');
  assert.equal(h.$('merge-download').disabled,false);
  h.$('merge-download').onclick();h.$('merge-csv-download').onclick();
  assert.deepEqual(JSON.parse(await h.downloads[0].blob.text()),[{id:'a',title:'My title',questionText:'My question'}]);
  assert.deepEqual(C.readRubric(await h.downloads[1].blob.text()).groups[0].rows[0].slice(0,3),['a','My title','My question']);
  assert.deepEqual(JSON.parse(h.$('after-paste').value),[{id:'a',title:'New',questionText:'Same'}]);
  h.run('selectChoices([comparison.model.changes[0]],"after")');
  assert.equal(h.run('comparison.choices.get(comparison.model.changes[0].id)'),'after');
  h.$('clear-choices').onclick();
  assert.equal(h.run('comparison.choices.size'),0);
});

test('custom editor starts with After, applies plain text and reopens the saved result',()=>{
  const h=harness();
  h.paste('before',raw('Old','A'));h.paste('after',raw('New','B'));h.flush();
  h.$('keep-all-after').onclick();
  h.run('openCustomEditor(comparison.model.changes.find(r=>r.key==="questionText"))');
  assert.equal(h.$('custom-edit-dialog').open,true);
  const textarea=h.$('custom-edit-fields').children[0].children[1];
  assert.equal(textarea.value,'B');
  textarea.value='My new question';
  h.$('custom-edit-form').onsubmit({preventDefault(){}});
  assert.equal(h.$('custom-edit-dialog').open,false);
  assert.equal(h.run('J.merge(comparison.model,comparison.choices)[0].questionText'),'My new question');
  h.run('openCustomEditor(comparison.model.changes.find(r=>r.key==="questionText"))');
  assert.equal(h.$('custom-edit-fields').children[0].children[1].value,'My new question');
  h.$('custom-edit-fields').children[0].children[1].value='Discard this';
  h.$('custom-edit-cancel').onclick();
  assert.equal(h.run('J.merge(comparison.model,comparison.choices)[0].questionText'),'My new question');
});
test('rating editor uses individual fields and preserves untouched rating metadata',()=>{
  const h=harness();
  const data=text=>JSON.stringify([{id:'a',answerOptions:[{text,score:2,requiresJustification:true,extra:{preserve:1}}]}]);
  h.paste('before',data('Before'));h.paste('after',data('After'));h.flush();
  h.run('openCustomEditor(comparison.model.changes[0])');
  const card=h.$('custom-edit-fields').children[1];
  assert.equal(card.children[1].children[1].value,'After');
  card.children[1].children[1].value='Custom rating';
  card.children[2].children[1].value='5';
  h.$('custom-edit-form').onsubmit({preventDefault(){}});
  assert.equal(h.$('custom-edit-dialog').open,false);
  assert.deepEqual(JSON.parse(h.run('JSON.stringify(J.merge(comparison.model,comparison.choices))')),[{id:'a',answerOptions:[{text:'Custom rating',score:5,requiresJustification:true,extra:{preserve:1}}]}]);
});
