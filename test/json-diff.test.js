const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../json-diff.js');
const parse = data => J.parse(JSON.stringify(data));
const compare = (a,b) => J.compare(parse(a),parse(b));
const chooseAll = (model,side) => new Map(model.changes.map(r=>[r.id,side]));
const a = {criteria:[
  {id:'a',title:'First',questionText:'Original',answerOptions:[{text:'Pass',score:5}],unknown:{x:true}},
  {id:'b',title:'Second',required:true},
  {id:'c',title:'Third'}
],settings:{enabled:false}};
const b = {criteria:[
  {id:'c',title:'Third'},
  {id:'new',title:'Added'},
  {id:'a',title:'First renamed',questionText:'Updated',answerOptions:[{text:'Pass',score:3}],unknown:{x:true}}
],settings:{enabled:true},source:'new'};
test('aligns criteria by ID and independently resolves changed fields, additions, removals and metadata',()=>{
  const model=compare(a,b);
  assert.equal(model.groups.find(g=>g.id==='b').kind,'removed');
  assert.equal(model.groups.find(g=>g.id==='new').kind,'added');
  const group=model.groups.find(g=>g.id==='a');
  assert.deepEqual(group.rows.filter(r=>r.changed).map(r=>r.key),['title','questionText','answerOptions']);
  const choices=chooseAll(model,'after');
  choices.set(group.rows.find(r=>r.key==='questionText').id,'before');
  choices.set(model.groups.find(g=>g.id==='b').rows[0].id,'before');
  const merged=J.merge(model,choices);
  assert.deepEqual(merged.criteria.map(c=>c.id),['b','c','new','a']);
  assert.deepEqual(merged.criteria.at(-1),{...b.criteria.at(-1),questionText:'Original'});
  assert.deepEqual(merged.settings,b.settings);
  assert.equal(a.criteria[0].title,'First');
});
test('all-before and all-after reconstruct their respective documents',()=>{
  for(const [left,right] of [[a,b],[a,{criteria:[a.criteria[1],{id:'d'},a.criteria[2]],settings:{enabled:false}}],[a,{criteria:[{id:'other'}]}],[[],[{id:'new'}]]]){
    const model=compare(left,right);
    assert.deepEqual(J.merge(model,chooseAll(model,'before')),left);
    assert.deepEqual(J.merge(model,chooseAll(model,'after')),right);
    assert.deepEqual(J.merge(model,new Map()),left);
  }
});
test('defaults unresolved decisions to before and preserves null, absent fields and nested wrappers',()=>{
  const model=compare({rubric:{criteria:[{id:'a',value:null}],extra:true},source:{x:2}}, {rubric:{criteria:[{id:'a',enabled:false}]},source:{x:3}});
  assert.deepEqual(J.merge(model,new Map()),model.before.data);
  const choices=new Map([[model.changes.find(r=>r.key==='enabled').id,'after']]);
  assert.deepEqual(J.merge(model,choices),{rubric:{criteria:[{id:'a',value:null,enabled:false}],extra:true},source:{x:2}});
  assert.deepEqual(J.merge(model,chooseAll(model,'after')),model.after.data);
  assert.deepEqual(J.merge(model,chooseAll(model,'before')),model.before.data);
});
test('partial merge keeps unapproved removals, additions, order and metadata at Before',()=>{
  const model=compare(a,b);
  const title=model.changes.find(r=>r.key==='title');
  const question=model.changes.find(r=>r.key==='questionText');
  const choices=new Map([[title.id,'after'],[question.id,J.customChoice(question,'Custom question')]]);
  assert.deepEqual(J.merge(model,choices),{...a,criteria:[{...a.criteria[0],title:b.criteria.at(-1).title,questionText:'Custom question'},...a.criteria.slice(1)]});
  assert.equal(choices.size,2);
});
test('object key ordering does not create false changes, but rating order does',()=>{
  const model=compare([{id:'a',data:{x:1,y:2},answerOptions:[1,2]}],[{id:'a',data:{y:2,x:1},answerOptions:[2,1]}]);
  assert.deepEqual(model.changes.map(r=>r.key),['answerOptions']);
});
test('validates format and criterion IDs, supports empty criteria and BOM',()=>{
  assert.throws(()=>J.parse('{}'),/criteria/);
  assert.throws(()=>parse([{}]),/nonblank/);
  assert.throws(()=>parse([{id:'x'},{id:'x'}]),/Duplicate/);
  assert.throws(()=>compare([],{criteria:[]}),/same JSON/);
  assert.equal(J.parse('\uFEFF{"criteria":[]}').ids.length,0);
});
test('diff highlights edits without losing either side or highlighting unchanged suffix',()=>{
  const [left,right]=J.diffText('An old sentence.\nTables: keep this text.','A new sentence.\nTables: keep this text.');
  assert.equal(left.map(p=>p.text).join(''),'An old sentence.\nTables: keep this text.');
  assert.equal(right.map(p=>p.text).join(''),'A new sentence.\nTables: keep this text.');
  assert.ok(left.some(p=>!p.changed&&p.text.includes('Tables: keep this text.')));
  assert.ok(right.some(p=>p.changed&&p.text.includes('new')));
});
test('keeps only decisions whose field and both values remain unchanged after editing either input',()=>{
  const old=compare([{id:'a',title:'Old',questionText:'A'}],[{id:'a',title:'New',questionText:'B'}]);
  const next=compare([{id:'a',extra:1,questionText:'A',title:'Old'}],[{id:'a',extra:2,questionText:'C',title:'New'}]);
  const kept=J.carryChoices(old,next,chooseAll(old,'after'));
  assert.equal(kept.size,1);
  assert.equal(kept.get(next.changes.find(r=>r.key==='title').id),'after');
  assert.equal(kept.has(next.changes.find(r=>r.key==='questionText').id),false);
  assert.equal(kept.has(next.changes.find(r=>r.key==='extra').id),false);
});
test('merges custom fields and unchanged fields without mutating either original',()=>{
  const model=compare([{id:'a',title:'Old',questionText:'Same',answerOptions:[{text:'Old',score:2}]}],[{id:'a',title:'New',questionText:'Same',answerOptions:[{text:'New',score:3}]}]);
  const choices=chooseAll(model,'after');
  const rows=model.groups.find(g=>g.id==='a').rows;
  const set=(key,value)=>{const row=rows.find(r=>r.key===key);choices.set(row.id,J.customChoice(row,value));};
  set('questionText','My question');set('answerOptions',[{text:'My wording',score:5}]);
  assert.deepEqual(J.merge(model,choices),[{id:'a',title:'New',questionText:'My question',answerOptions:[{text:'My wording',score:5}]}]);
  assert.equal(model.after.data[0].questionText,'Same');
  assert.equal(model.after.data[0].answerOptions[0].text,'New');
  assert.equal(J.carryChoices(model,compare(model.before.data,model.after.data),choices).size,3);
});
test('custom whole criteria retain IDs and can restore an edited removed criterion',()=>{
  const model=compare([{id:'old',title:'Old'}],[{id:'new',title:'New'}]);
  const choices=chooseAll(model,'after');
  for(const row of model.changes){
    const source=row.after===J.MISSING?row.before:row.after;
    choices.set(row.id,J.customChoice(row,{...source,title:'Edited '+source.title}));
    assert.throws(()=>J.customChoice(row,{id:'different'}),/original criterion ID/);
  }
  assert.deepEqual(J.merge(model,choices),[{id:'new',title:'Edited New'},{id:'old',title:'Edited Old'}]);
});
test('invalid custom rating arrays and custom order choices are rejected',()=>{
  const model=compare([{id:'a',answerOptions:[]},{id:'b'}],[{id:'b'},{id:'a',answerOptions:[{text:'New'}]}]);
  assert.throws(()=>J.customChoice(model.changes.find(r=>r.key==='answerOptions'),['bad']),/array of objects/);
  assert.throws(()=>J.customChoice(model.groups.find(g=>g.kind==='order').rows[0],['a','b']),/criterion order/);
});
