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
  const $=id=>{
    if(!nodes.has(id))nodes.set(id,{value:"",hidden:true,dataset:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},addEventListener(){},focus(){}});
    return nodes.get(id);
  };
  const context=vm.createContext({$: $,RubricJSONDiff:J,C,RubricConverter,downloadText(text,name,format){downloads.push({name,blob:new Blob([text],{type:(format==="csv"?"text/csv":"application/json")+";charset=utf-8"})});},window:{addEventListener(){}},state:{},error(message){if(message)errors.push(message);},confirm:()=>true,
    Blob,URL:{createObjectURL(value){blob=value;return 'blob:test';},revokeObjectURL(){}},document:{body:{append(){}}},
    el(){return {click(){downloads.push({name:this.download,blob});},remove(){}};},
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
  h.$('keep-all-after').onclick();
  assert.equal(h.$('merge-download').disabled,false);
  assert.equal(h.$('merge-csv-download').disabled,false);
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
  assert.equal(h.$('merge-download').disabled,true);
  assert.equal(h.$('merge-csv-download').disabled,true);
});
test('both export buttons download the resolved merge, not either original input',async()=>{
  const h=harness();
  h.$('compare-mode').onclick();
  assert.equal(h.$('merge-csv-download').hidden,false);
  h.paste('before',raw('Old','A'));h.paste('after',raw('New','B'));h.flush();
  h.run('selectChoices([comparison.model.changes.find(r=>r.key==="title")],"before")');
  h.$('merge-csv-download').onclick();
  assert.equal(h.downloads.length,0);
  h.run('selectChoices([comparison.model.changes.find(r=>r.key==="questionText")],"after")');
  h.$('merge-csv-download').onclick();h.$('merge-download').onclick();
  assert.deepEqual(h.downloads.map(d=>d.name),['after-merged.csv','after-merged.json']);
  assert.equal(h.downloads[0].blob.type,'text/csv;charset=utf-8');
  const doc=C.readRubric(await h.downloads[0].blob.text());
  assert.deepEqual(doc.groups[0].rows[0].slice(0,3),['a','Old','B']);
  assert.deepEqual(JSON.parse(await h.downloads[1].blob.text()),[{id:'a',title:'Old',questionText:'B'}]);
  h.paste('after','{');
  h.$('merge-csv-download').onclick();
  assert.equal(h.downloads.length,2);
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
