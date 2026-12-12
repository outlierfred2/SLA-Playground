const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../csv.js');
const R=require('../rubric-converter.js');
const fs=require('node:fs');
const vm=require('node:vm');

const criterion={id:'a',index:0,title:'Accuracy',questionText:'Correct?',questionDescription:'Text with "quotes", commas\nand line breaks',required:false,useAllSteps:false,useAllErrorCategories:false,steps:['s1','s2'],errorCategories:['[Fail - A]','[Non-Fail - B]'],rubricFailureType:'',answerOptions:[{text:'Fail',score:0,requiresJustification:true,errorCategory:null},{text:'Partial',score:2.5,requiresJustification:false,errorCategory:null},{text:'Pass',score:5,requiresJustification:false,errorCategory:null}]};
test('both directions use standard SLA columns and retain the mapped JSON values',()=>{
  for(const shape of [[criterion],{criteria:[criterion]},{rubric:{criteria:[criterion]}}]){
    const csv=R.jsonToCSV(JSON.stringify(shape));
    const doc=C.readRubric(csv.text);
    assert.deepEqual(doc.headers,C.HEADERS);
    assert.equal(csv.optionCount,3);
    assert.deepEqual(doc.groups[0].rows[1].slice(0,10),Array(10).fill(''));
    assert.deepEqual(csv.warnings,[]);
    const json=R.csvToJSON('\uFEFF'+csv.text);
    assert.deepEqual(JSON.parse(json.text),{criteria:[criterion]});
    assert.deepEqual(C.readRubric(R.jsonToCSV(json.text).text).groups,doc.groups);
  }
});
test('empty rubric and criterion without options are representable',()=>{
  assert.deepEqual(JSON.parse(R.csvToJSON(R.jsonToCSV('[]').text).text),{criteria:[]});
  const csv=R.jsonToCSV(JSON.stringify([{id:'empty',answerOptions:[]}]));
  assert.equal(csv.optionCount,0);
  assert.deepEqual(JSON.parse(R.csvToJSON(csv.text).text).criteria[0].answerOptions,[]);
});
test('warn about unsupported metadata and accept step objects with IDs',()=>{
  const csv=R.jsonToCSV(JSON.stringify({name:'Example',criteria:[{...criterion,steps:[{id:'step',name:'Step name'}],defaultScore:0,answerOptions:[{text:'Fail',score:0,requiresJustification:false,errorCategory:'Category'}]}]}));
  for(const value of ['name','defaultScore','error-category'])assert.ok(csv.warnings.some(w=>w.includes(value)));
  assert.deepEqual(JSON.parse(R.csvToJSON(csv.text).text).criteria[0].steps,['step']);
});
test('invalid data fails instead of producing a malformed export',()=>{
  assert.throws(()=>R.jsonToCSV('{"criteria":[{"id":"a"},{"id":"a"}]}'),/Duplicate/);
  assert.throws(()=>R.jsonToCSV('[{"id":"a","answerOptions":[null]}]'),/object/);
  assert.throws(()=>R.jsonToCSV('[{"id":"a","answerOptions":[{"score":"bad"}]}]'),/number/);
  assert.throws(()=>R.jsonToCSV('[{"id":"a","errorCategories":["a;b"]}]'),/semicolons/);
  assert.throws(()=>R.csvToJSON('id,title'),/Missing/);
  const doc=C.readRubric(R.jsonToCSV(JSON.stringify([criterion])).text);
  doc.groups[0].rows[1][doc.index.title]='Conflicting title';
  assert.throws(()=>R.csvToJSON(C.writeRubric(doc)),/conflicting title/);
});
test('extra CSV columns are explicitly flagged',()=>{
  const doc=C.readRubric(R.jsonToCSV(JSON.stringify([criterion])).text);
  const source=[doc.headers.concat('custom'),...doc.groups.flatMap(g=>g.rows.map(row=>row.concat('custom value')))].map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\n');
  assert.ok(R.csvToJSON(source).warnings.some(w=>w.includes('custom')));
});
function harness(){
  const nodes=new Map(),timers=new Map(),downloads=[];let timer=0;
  const $=id=>{
    if(!nodes.has(id))nodes.set(id,{value:'',hidden:true,dataset:{},classList:{add(){},remove(){}},setAttribute(){},addEventListener(){},focus(){},replaceChildren(){}});
    return nodes.get(id);
  };
  const context=vm.createContext({$,RubricConverter:R,error(){},el:(tag,cls,text)=>({text}),downloadText:(text,name,format)=>downloads.push({text,name,format}),setTimeout(fn){timers.set(++timer,fn);return timer;},clearTimeout(id){timers.delete(id);}});
  const run=code=>vm.runInContext(code,context);
  run(fs.readFileSync(require.resolve('../converter.js'),'utf8'));
  const flush=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}};
  const paste=text=>{$('converter-input').value=text;$('converter-input').oninput();};
  return {$,run,flush,paste,downloads};
}
test('live conversion, mode switching, downloads, errors and clear',()=>{
  const h=harness();
  h.$('converter-mode').onclick();
  assert.equal(h.$('comparison').hidden,true);
  assert.equal(h.$('merge-csv-download').hidden,true);
  h.paste(JSON.stringify([criterion]));
  assert.equal(h.$('converter-download').disabled,true);
  h.flush();
  const csv=h.$('converter-output').value;
  h.$('converter-download').onclick();
  assert.equal(h.downloads[0].name,'rubric.csv');
  h.$('csv-to-json').onclick();
  h.paste(csv);h.flush();
  assert.deepEqual(JSON.parse(h.$('converter-output').value),{criteria:[criterion]});
  h.$('converter-download').onclick();
  assert.equal(h.downloads[1].name,'rubric.json');
  h.$('json-to-csv').onclick();h.flush();
  assert.equal(h.$('converter-output').value,csv);
  h.paste('{');h.flush();
  assert.equal(h.$('converter-status').dataset.state,'invalid');
  h.$('converter-download').onclick();
  assert.equal(h.downloads.length,2);
  h.$('converter-clear').onclick();
  assert.equal(h.$('converter-output').value,'');
});
test('file upload selects direction; newer paste supersedes a pending read',async()=>{
  const h=harness(), csv=R.jsonToCSV(JSON.stringify([criterion])).text;
  await h.run('loadConverterFile({name:"sample.csv",text:()=>Promise.resolve('+JSON.stringify(csv)+')})');
  h.flush();
  assert.equal(h.run('converterDirection'),'csv');
  h.$('converter-download').onclick();
  assert.equal(h.downloads[0].name,'sample.json');
  h.run('loadConverterFile({name:"late.csv",text:()=>new Promise(resolve=>{globalThis.finishRead=resolve;})})');
  h.paste(C.writeRubric(C.emptyRubric()));h.flush();
  h.run('finishRead('+JSON.stringify(csv)+')');await Promise.resolve();h.flush();
  assert.deepEqual(JSON.parse(h.$('converter-output').value),{criteria:[]});
});
