/* Convert between SLA's nested JSON criteria and grouped rubric CSV rows. */
(function(root) {
  "use strict";
  const C = typeof module !== "undefined" && module.exports ? require("./csv.js") : root.RubricCSV;
  const J = typeof module !== "undefined" && module.exports ? require("./json-diff.js") : root.RubricJSONDiff;
  const textFields = ["id","title","questionText","questionDescription","rubricFailureType"];
  const boolFields = ["required","useAllSteps","useAllErrorCategories"];
  const knownCriterion = new Set([...textFields,...boolFields,"steps","stepIds","errorCategories","answerOptions","index"]);
  const knownOption = new Set(["text","score","requiresJustification","errorCategory"]);
  const optionColumns = ["answerOptionText","answerOptionScore","answerOptionRequiresJustification"];
  const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const meaningful = v => v != null && v !== "" && (!Array.isArray(v) || v.length > 0);
  function warnUnsupported(obj, known, label, warnings) {
    for (const [key,value] of Object.entries(obj)) {
      if (!known.has(key) && meaningful(value)) warnings.add(label + " field \"" + key + "\" has no standard CSV column and will not be exported.");
    }
  }
  function string(value,label) {
    if(value==null)return "";
    if(typeof value!=="string")throw new Error(label+" must be a string.");
    return value;
  }
  function boolean(value,label) {
    if(value==null)return "";
    if(typeof value!=="boolean")throw new Error(label+" must be a boolean.");
    return String(value);
  }
  function number(value,label) {
    if(value==null)return "";
    if(typeof value!=="number"||!Number.isFinite(value))throw new Error(label+" must be a finite number.");
    return String(value);
  }
  function list(value,label) {
    if(value==null)return "";
    if(!Array.isArray(value)||!value.every(v=>typeof v==="string"&&v.trim()&&!v.includes(";")))throw new Error(label+" must be an array of nonblank strings without semicolons.");
    return value.join("; ");
  }
  function matchCategory(text,categories) {
    const token=text.trimStart().match(/^\[[^\]\r\n]+\]/)?.[0];
    const matches=token?categories.filter(c=>c===token||c.endsWith(" "+token)):[];
    return matches.length===1?matches[0]:null;
  }
  function stepIds(steps,label) {
    if (steps==null) return [];
    if (!Array.isArray(steps)) throw new Error(label+" must be an array.");
    return steps.map(step => isObject(step) ? step.id ?? step.stepId : step);
  }
  function jsonToCSV(source) {
    const parsed = J.parse(source), warnings = new Set(), criteria=[];
    if (parsed.shape === "rubric") warnUnsupported(parsed.data,new Set(["rubric"]),"Document metadata",warnings);
    if (parsed.shape !== "array") warnUnsupported(parsed.container,new Set(["criteria"]),"Rubric metadata",warnings);
    let optionCount = 0;
    for (const [index,criterion] of [...parsed.byId.values()].entries()) {
      const label = "Criterion " + criterion.id;
      warnUnsupported(criterion,knownCriterion,"Criterion",warnings);
      if (criterion.index!=null&&criterion.index!==index) warnings.add("CSV stores criterion order, not custom index values.");
      const steps=stepIds(criterion.steps??criterion.stepIds,label+".steps");
      if (criterion.steps != null && criterion.stepIds != null && JSON.stringify(steps) !== JSON.stringify(stepIds(criterion.stepIds,label+".stepIds"))) {
        throw new Error(label + " has conflicting steps and stepIds.");
      }
      if (Array.isArray(criterion.steps)&&criterion.steps.some(isObject)) warnings.add("CSV stores step IDs only, not step objects.");
      const fields = {};
      for (const key of textFields) fields[key] = string(criterion[key],label+"."+key);
      for (const key of boolFields) fields[key] = boolean(criterion[key],label+"."+key);
      fields.stepIds = list(steps,label+".steps");
      fields.errorCategories = list(criterion.errorCategories,label+".errorCategories");
      const categories=readList(fields.errorCategories);
      const options = criterion.answerOptions ?? [];
      if (!Array.isArray(options)) throw new Error(label + ".answerOptions must be an array.");
      fields.answerOptions=options.map((option,i) => {
        if (!isObject(option)) throw new Error(label + " rating option " + (i+1) + " must be an object.");
        warnUnsupported(option,knownOption,"Rating option",warnings);
        const optionLabel = label+" rating option "+(i+1);
        const text=string(option.text,optionLabel+".text");
        const score=number(option.score,optionLabel+".score");
        const requiresJustification=boolean(option.requiresJustification,optionLabel+".requiresJustification");
        if ([text,score,requiresJustification].every(v=>v==="")) {
          throw new Error(optionLabel + " is empty and cannot be distinguished from a criterion with no rating options in CSV.");
        }
        if(Object.hasOwn(option,"errorCategory")&&(option.errorCategory??null)!==matchCategory(text,categories)) warnings.add("Some rating error-category assignments cannot be recovered exactly from CSV. Export JSON to retain those assignments.");
        optionCount++;
        return {text,score,requiresJustification};
      });
      criteria.push(fields);
    }
    const doc=C.fromJSON(criteria);
    const text = C.writeRubric(doc);
    // Validate the generated data against the reverse converter as well.
    csvToJSON(text);
    return {text,warnings:[...warnings],count:doc.groups.length,criteriaCount:doc.groups.length,optionCount};
  }
  function readBoolean(value,label) {
    if (!value.trim()) return null;
    if (/^true$/i.test(value.trim())) return true;
    if (/^false$/i.test(value.trim())) return false;
    throw new Error(label+" must be true or false.");
  }
  function readNumber(value,label) {
    if (!value.trim()) return null;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) || !Number.isFinite(Number(value))) {
      throw new Error(label+" must be a finite number.");
    }
    return Number(value);
  }
  const readList = value => value.split(";").map(v=>v.trim()).filter(Boolean);
  function csvToJSON(source) {
    const doc = C.readRubric(source), warnings = new Set();
    let optionCount = 0;
    const criteria = doc.groups.map((group,index) => {
      const first = group.rows[0], get = (row,key) => row[doc.index[key]], id = get(first,"id");
      const label = "Criterion "+id, criterion = {id,index};
      for (const key of textFields.filter(k=>k!=="id")) criterion[key] = get(first,key);
      for (const key of boolFields) criterion[key] = readBoolean(get(first,key),label+"."+key);
      criterion.steps = readList(get(first,"stepIds"));
      criterion.errorCategories = readList(get(first,"errorCategories"));
      criterion.answerOptions = [];
      for (const [i,row] of group.rows.entries()) {
        for (const key of doc.headers) {
          if (!C.HEADERS.includes(key) && get(row,key) !== "") warnings.add("CSV column \"" + key + "\" has no standard JSON mapping and will not be exported.");
          if (i > 0 && C.HEADERS.includes(key) && !optionColumns.includes(key) && get(row,key) !== "" && get(row,key) !== get(first,key)) {
            throw new Error(label+" has conflicting "+key+" on continuation row "+(i+1)+".");
          }
        }
        if (optionColumns.every(key=>get(row,key)==="")) continue;
        criterion.answerOptions.push({
          text:get(row,"answerOptionText"),
          score:readNumber(get(row,"answerOptionScore"),label+" rating option "+(i+1)+" score"),
          requiresJustification:readBoolean(get(row,"answerOptionRequiresJustification"),label+" rating option "+(i+1)+" justification"),
          errorCategory:matchCategory(get(row,"answerOptionText"),criterion.errorCategories)
        });
        if(criterion.answerOptions.at(-1).errorCategory===null&&/^\s*\[(?:Non-Fail|Fail)\b/i.test(get(row,"answerOptionText"))) warnings.add("Some ratings have no unique matching error category; their JSON errorCategory is null.");
        optionCount++;
      }
      return criterion;
    });
    const text = JSON.stringify({criteria},null,2)+"\n";
    J.parse(text);
    return {text,warnings:[...warnings],count:criteria.length,criteriaCount:criteria.length,optionCount};
  }
  const api = {jsonToCSV,csvToJSON};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RubricConverter = api;
})(globalThis);
