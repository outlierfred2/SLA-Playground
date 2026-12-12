const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../csv.js');
const R=require('../rubric-converter.js');
const category='[All] [All] [Fail - Persona]';
const criterion={id:'a',index:0,title:'Prompt',questionText:'Rate it',questionDescription:'Multi-line\nwith "quotes", commas',required:false,useAllSteps:false,steps:['step-1','step-2'],errorCategories:[category],useAllErrorCategories:false,rubricFailureType:'',answerOptions:[{text:'[Fail - Persona]\nWrong',score:0,requiresJustification:true,errorCategory:category},{text:'[No Issues]',score:5,requiresJustification:false,errorCategory:null}]};
test('converts all wrappers into standard CSV and reconstructs typed rubric JSON',()=>{
  for(const source of [[criterion],{criteria:[criterion]},{rubric:{criteria:[criterion]}}]){
    const result=R.jsonToCSV(JSON.stringify(source));
    assert.deepEqual(result.warnings,[]);
    assert.equal(result.criteriaCount,1);
    assert.equal(result.optionCount,2);
    const csv=C.readRubric(result.text);
    assert.deepEqual(csv.headers,C.HEADERS);
    assert.deepEqual(csv.groups[0].rows[1].slice(0,10),Array(10).fill(''));
    const reverse=R.csvToJSON(result.text);
    assert.deepEqual(JSON.parse(reverse.text),{criteria:[criterion]});
    assert.deepEqual(reverse.warnings,[]);
  }
});
test('round-trips empty rubrics and criteria without rating options',()=>{
  for(const criteria of [[],[{id:'a',answerOptions:[]}]]){
    const csv=R.jsonToCSV(JSON.stringify({criteria}));
    const json=R.csvToJSON(csv.text);
    assert.equal(json.criteriaCount,criteria.length);
    assert.equal(json.optionCount,0);
    assert.equal(R.jsonToCSV(json.text).text,csv.text);
  }
});
test('warns on nonrepresentable metadata and ambiguous category mapping',()=>{
  const data={rubric:{criteria:[{...criterion,defaultScore:5,answerOptions:[{...criterion.answerOptions[0],errorCategory:'other'}]}]},source:{version:1}};
  const result=R.jsonToCSV(JSON.stringify(data));
  assert.match(result.warnings.join(' '),/source/);
  assert.match(result.warnings.join(' '),/defaultScore/);
  assert.match(result.warnings.join(' '),/error-category/);
  const ambiguous={...criterion,errorCategories:[category,'[All] [Other] [Fail - Persona]']};
  const reverse=R.csvToJSON(R.jsonToCSV(JSON.stringify([ambiguous])).text);
  assert.equal(JSON.parse(reverse.text).criteria[0].answerOptions[0].errorCategory,null);
  assert.match(reverse.warnings.join(' '),/no unique/);
});
test('rejects malformed input and incompatible list or rating values',()=>{
  assert.throws(()=>R.jsonToCSV('{'),/JSON|property/);
  assert.throws(()=>R.jsonToCSV(JSON.stringify([{id:'a'},{id:'a'}])),/Duplicate/);
  assert.throws(()=>R.jsonToCSV(JSON.stringify([{id:'a',steps:['a;b']}])) ,/semicolons/);
  assert.throws(()=>R.jsonToCSV(JSON.stringify([{id:'a',answerOptions:[{}]}])),/empty/);
  assert.throws(()=>R.csvToJSON('id,title'),/Missing/);
});
