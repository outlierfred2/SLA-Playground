const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const C = require('../csv.js');
const J = require('../json-diff.js');

const fixture = [
  C.HEADERS,
  ['id-1','Prompt - Persona','Rate it','A multiline\ntext with "quotes", and commas','true','true','','false','[All] [All] [Fail - Persona]','','[Fail - Persona]\n- Wrong','2','true'],
  ['','','','','','','','','','','[No Issues] Correct','5','false'],
  ['id-2','Other','Question','','true','false','step-1','true','','','Rating','0','false']
].map(row => row.map(v => '"' + v.replaceAll('"','""') + '"').join(',')).join('\r\n')+'\r\n';

test('grouping, multiline fields, quotes, zero, BOM and byte-for-byte unchanged round-trip',()=>{
  const source='\uFEFF'+fixture;
  const doc=C.readRubric(source);
  assert.equal(doc.groups.length,2);
  assert.equal(doc.groups[0].rows.length,2);
  assert.equal(doc.groups[0].rows[0][3],'A multiline\ntext with "quotes", and commas');
  assert.equal(doc.groups[1].rows[0][11],'0');
  assert.equal(C.writeRubric(doc),source);
});
test('editing preserves all other cells and row/header order',()=>{
  const doc=C.readRubric(fixture);
  doc.groups[0].rows[1][10]='Changed, with "quotes"\nnext line';
  const exported=C.writeRubric(doc);
  assert.equal(exported.endsWith('\r\n'),true);
  const reopened=C.readRubric(exported);
  assert.deepEqual(reopened.groups,doc.groups);
  assert.deepEqual(reopened.headers,C.HEADERS);
});
test('add/remove options and criteria preserve IDs and continuation cells',()=>{
  const doc=C.readRubric(fixture);
  const g=doc.groups[0];
  C.removeOption(doc,g,0);
  assert.equal(g.rows[0][0],'id-1');
  assert.equal(g.rows[0][1],'Prompt - Persona');
  assert.equal(g.rows[0][11],'5');
  C.addOption(doc,g)[10]='new rating';
  const newGroup=C.addCriterion(doc,'new-id');
  newGroup.rows[0][11]='4';
  const reopened=C.readRubric(C.writeRubric(doc));
  assert.deepEqual(reopened.groups,doc.groups);
  assert.deepEqual(reopened.groups[0].rows[1].slice(0,10),Array(10).fill(''));
  assert.throws(()=>C.addCriterion(doc,'id-1'),/unique/);
});
test('invalid input rejected',()=>{
  assert.throws(()=>C.readRubric('id,title'),/Missing/);
  assert.throws(()=>C.parseCSV('"unfinished'),/quoted/);
  assert.throws(()=>C.readRubric(fixture+'a,b'),/columns/);
});
test('blank rubric is valid',()=>{
  const doc=C.emptyRubric();
  assert.equal(doc.groups.length,0);
  assert.deepEqual(C.readRubric(C.writeRubric(doc)).headers,C.HEADERS);
});
test('merged JSON exports approved values as SLA CSV with continuation rows',()=>{
  const original={id:'a',title:'Old',questionText:'Original',questionDescription:'Text, with "quotes"\nand newlines',required:false,useAllSteps:false,steps:[{id:'step-1'},'step-2'],useAllErrorCategories:false,errorCategories:['[Fail - A]','[Non-Fail - B]'],rubricFailureType:'',answerOptions:[{text:'Original rating',score:5,requiresJustification:false}]};
  const updated={...original,title:'New',questionText:'Updated',answerOptions:[{text:'Fail, "quoted"\nreason',score:0,requiresJustification:true},{text:'Pass',score:5,requiresJustification:false}]};
  const before={rubric:{criteria:[original,{id:'removed',title:'Remove'}]},source:'before'};
  const after={rubric:{criteria:[{id:'added',title:'Add',answerOptions:[]},updated]},source:'after'};
  const model=J.compare(J.parse(JSON.stringify(before)),J.parse(JSON.stringify(after)));
  const choices=new Map(model.changes.map(r=>[r.id,r.key==='title'?'before':'after']));
  const merged=J.merge(model,choices);
  const exported=C.readRubric(C.writeRubric(C.fromJSON(merged)));
  assert.deepEqual(exported.headers,C.HEADERS);
  assert.deepEqual(exported.groups.map(g=>g.rows[0][0]),['added','a']);
  assert.deepEqual(exported.groups[1].rows,[
    ['a','Old','Updated',original.questionDescription,'false','false','step-1; step-2','false','[Fail - A]; [Non-Fail - B]','','Fail, "quoted"\nreason','0','true'],
    ['','','','','','','','','','','Pass','5','false']
  ]);
  assert.deepEqual(exported.groups[0].rows,[['added','Add',...Array(11).fill('')]]);
  for(const shape of [merged.rubric.criteria,merged.rubric,merged]) assert.deepEqual(C.fromJSON(shape).groups,exported.groups);
});
test('JSON conversion handles empty rubrics, direct step IDs and rejects malformed values',()=>{
  assert.equal(C.fromJSON([]).groups.length,0);
  assert.equal(C.fromJSON([{id:'a',stepIds:['x','y']}]).groups[0].rows[0][6],'x; y');
  assert.throws(()=>C.fromJSON([{id:'a'},{id:'a'}]),/unique/);
  assert.throws(()=>C.fromJSON([{id:'a',errorCategories:[{}]}]),/errorCategories/);
  assert.throws(()=>C.fromJSON([{id:'a',answerOptions:{}}]),/array/);
});
if(process.env.SLA_TEST_CSV) test('supplied rubric: unchanged and edited round-trip',()=>{
  const text=fs.readFileSync(process.env.SLA_TEST_CSV,'utf8');
  const doc=C.readRubric(text);
  assert.equal(C.writeRubric(doc),text);
  const original=C.parseCSV(text).rows;
  assert.deepEqual([doc.headers,...doc.groups.flatMap(g=>g.rows)],original);
  doc.groups[0].rows[0][doc.index.questionDescription]+='\nTest, with "quotes".';
  assert.deepEqual(C.readRubric(C.writeRubric(doc)).groups,doc.groups);
});
