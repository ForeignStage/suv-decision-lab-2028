/* Generated from case.schema.json using Ajv. Rebuild with npm run schema. */
"use strict";
export const validate = validate10;
export default validate10;
const schema11 = {"$schema":"http://json-schema.org/draft-07/schema#","title":"车企改款委员会业务输入","type":"object","required":["case_id","question","market_cards","assumptions","brief_outline"],"properties":{"case_id":{"type":"string","pattern":"\\S"},"question":{"type":"string","pattern":"\\S"},"market_cards":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string","pattern":"\\S"},"report":{"type":"string","pattern":"\\S"},"metric":{"type":"string","pattern":"\\S"},"period":{"type":"string","pattern":"\\S"},"unit":{"type":"string","pattern":"\\S"},"locator":{"type":"string","pattern":"\\S"},"value":{"type":["number","null"]},"source_url":{"type":"string"}},"required":["id","report","metric","period","unit","value","locator"]}},"assumptions":{"type":"object","properties":{"currency":{"const":"CNY"},"evidence_id":{"type":"string","pattern":"\\S"},"sales_horizon":{"type":"string","pattern":"\\S","description":"省略时采用上市后三年、较维持现款的累计增量销量；明确提供的期间或销量口径不得冲突。"},"kind":{"type":"string","pattern":"\\S"},"launch_year":{"type":"integer"},"one_time_cost_yuan":{"type":"number","minimum":0},"contribution_per_unit_yuan":{"type":"number","exclusiveMinimum":0},"active_incremental_units":{"type":"integer","minimum":0,"maximum":9007199254740991},"expected_incremental_units":{"type":"integer","minimum":0,"maximum":9007199254740991},"downside_incremental_units":{"type":"integer","minimum":0,"maximum":9007199254740991},"sales_horizon_years":{"const":3},"sales_basis":{"const":"incremental_vs_carryover"},"min_net_yuan":{"type":"number","minimum":0,"description":"客户要求的最低三年净贡献，元。省略或零使用简化回本决策；净贡献为零仍应复审。"}},"required":["currency","one_time_cost_yuan","contribution_per_unit_yuan","active_incremental_units","expected_incremental_units","downside_incremental_units"]},"brief_outline":{"type":"array","minItems":4,"maxItems":4,"items":{"type":"string","pattern":"\\S"}}}};
const pattern0 = new RegExp("\\S", "u");

function validate10(data, {instancePath="", parentData, parentDataProperty, rootData=data}={}){
let vErrors = null;
let errors = 0;
if(data && typeof data == "object" && !Array.isArray(data)){
if(data.case_id === undefined){
const err0 = {instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: "case_id"},message:"must have required property '"+"case_id"+"'"};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
if(data.question === undefined){
const err1 = {instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: "question"},message:"must have required property '"+"question"+"'"};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
if(data.market_cards === undefined){
const err2 = {instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: "market_cards"},message:"must have required property '"+"market_cards"+"'"};
if(vErrors === null){
vErrors = [err2];
}
else {
vErrors.push(err2);
}
errors++;
}
if(data.assumptions === undefined){
const err3 = {instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: "assumptions"},message:"must have required property '"+"assumptions"+"'"};
if(vErrors === null){
vErrors = [err3];
}
else {
vErrors.push(err3);
}
errors++;
}
if(data.brief_outline === undefined){
const err4 = {instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: "brief_outline"},message:"must have required property '"+"brief_outline"+"'"};
if(vErrors === null){
vErrors = [err4];
}
else {
vErrors.push(err4);
}
errors++;
}
if(data.case_id !== undefined){
let data0 = data.case_id;
if(typeof data0 === "string"){
if(!pattern0.test(data0)){
const err5 = {instancePath:instancePath+"/case_id",schemaPath:"#/properties/case_id/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err5];
}
else {
vErrors.push(err5);
}
errors++;
}
}
else {
const err6 = {instancePath:instancePath+"/case_id",schemaPath:"#/properties/case_id/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err6];
}
else {
vErrors.push(err6);
}
errors++;
}
}
if(data.question !== undefined){
let data1 = data.question;
if(typeof data1 === "string"){
if(!pattern0.test(data1)){
const err7 = {instancePath:instancePath+"/question",schemaPath:"#/properties/question/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err7];
}
else {
vErrors.push(err7);
}
errors++;
}
}
else {
const err8 = {instancePath:instancePath+"/question",schemaPath:"#/properties/question/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err8];
}
else {
vErrors.push(err8);
}
errors++;
}
}
if(data.market_cards !== undefined){
let data2 = data.market_cards;
if(Array.isArray(data2)){
const len0 = data2.length;
for(let i0=0; i0<len0; i0++){
let data3 = data2[i0];
if(data3 && typeof data3 == "object" && !Array.isArray(data3)){
if(data3.id === undefined){
const err9 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "id"},message:"must have required property '"+"id"+"'"};
if(vErrors === null){
vErrors = [err9];
}
else {
vErrors.push(err9);
}
errors++;
}
if(data3.report === undefined){
const err10 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "report"},message:"must have required property '"+"report"+"'"};
if(vErrors === null){
vErrors = [err10];
}
else {
vErrors.push(err10);
}
errors++;
}
if(data3.metric === undefined){
const err11 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "metric"},message:"must have required property '"+"metric"+"'"};
if(vErrors === null){
vErrors = [err11];
}
else {
vErrors.push(err11);
}
errors++;
}
if(data3.period === undefined){
const err12 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "period"},message:"must have required property '"+"period"+"'"};
if(vErrors === null){
vErrors = [err12];
}
else {
vErrors.push(err12);
}
errors++;
}
if(data3.unit === undefined){
const err13 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "unit"},message:"must have required property '"+"unit"+"'"};
if(vErrors === null){
vErrors = [err13];
}
else {
vErrors.push(err13);
}
errors++;
}
if(data3.value === undefined){
const err14 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "value"},message:"must have required property '"+"value"+"'"};
if(vErrors === null){
vErrors = [err14];
}
else {
vErrors.push(err14);
}
errors++;
}
if(data3.locator === undefined){
const err15 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/required",keyword:"required",params:{missingProperty: "locator"},message:"must have required property '"+"locator"+"'"};
if(vErrors === null){
vErrors = [err15];
}
else {
vErrors.push(err15);
}
errors++;
}
if(data3.id !== undefined){
let data4 = data3.id;
if(typeof data4 === "string"){
if(!pattern0.test(data4)){
const err16 = {instancePath:instancePath+"/market_cards/" + i0+"/id",schemaPath:"#/properties/market_cards/items/properties/id/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err16];
}
else {
vErrors.push(err16);
}
errors++;
}
}
else {
const err17 = {instancePath:instancePath+"/market_cards/" + i0+"/id",schemaPath:"#/properties/market_cards/items/properties/id/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err17];
}
else {
vErrors.push(err17);
}
errors++;
}
}
if(data3.report !== undefined){
let data5 = data3.report;
if(typeof data5 === "string"){
if(!pattern0.test(data5)){
const err18 = {instancePath:instancePath+"/market_cards/" + i0+"/report",schemaPath:"#/properties/market_cards/items/properties/report/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err18];
}
else {
vErrors.push(err18);
}
errors++;
}
}
else {
const err19 = {instancePath:instancePath+"/market_cards/" + i0+"/report",schemaPath:"#/properties/market_cards/items/properties/report/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err19];
}
else {
vErrors.push(err19);
}
errors++;
}
}
if(data3.metric !== undefined){
let data6 = data3.metric;
if(typeof data6 === "string"){
if(!pattern0.test(data6)){
const err20 = {instancePath:instancePath+"/market_cards/" + i0+"/metric",schemaPath:"#/properties/market_cards/items/properties/metric/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err20];
}
else {
vErrors.push(err20);
}
errors++;
}
}
else {
const err21 = {instancePath:instancePath+"/market_cards/" + i0+"/metric",schemaPath:"#/properties/market_cards/items/properties/metric/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err21];
}
else {
vErrors.push(err21);
}
errors++;
}
}
if(data3.period !== undefined){
let data7 = data3.period;
if(typeof data7 === "string"){
if(!pattern0.test(data7)){
const err22 = {instancePath:instancePath+"/market_cards/" + i0+"/period",schemaPath:"#/properties/market_cards/items/properties/period/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err22];
}
else {
vErrors.push(err22);
}
errors++;
}
}
else {
const err23 = {instancePath:instancePath+"/market_cards/" + i0+"/period",schemaPath:"#/properties/market_cards/items/properties/period/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err23];
}
else {
vErrors.push(err23);
}
errors++;
}
}
if(data3.unit !== undefined){
let data8 = data3.unit;
if(typeof data8 === "string"){
if(!pattern0.test(data8)){
const err24 = {instancePath:instancePath+"/market_cards/" + i0+"/unit",schemaPath:"#/properties/market_cards/items/properties/unit/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err24];
}
else {
vErrors.push(err24);
}
errors++;
}
}
else {
const err25 = {instancePath:instancePath+"/market_cards/" + i0+"/unit",schemaPath:"#/properties/market_cards/items/properties/unit/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err25];
}
else {
vErrors.push(err25);
}
errors++;
}
}
if(data3.locator !== undefined){
let data9 = data3.locator;
if(typeof data9 === "string"){
if(!pattern0.test(data9)){
const err26 = {instancePath:instancePath+"/market_cards/" + i0+"/locator",schemaPath:"#/properties/market_cards/items/properties/locator/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err26];
}
else {
vErrors.push(err26);
}
errors++;
}
}
else {
const err27 = {instancePath:instancePath+"/market_cards/" + i0+"/locator",schemaPath:"#/properties/market_cards/items/properties/locator/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err27];
}
else {
vErrors.push(err27);
}
errors++;
}
}
if(data3.value !== undefined){
let data10 = data3.value;
if((!((typeof data10 == "number") && (isFinite(data10)))) && (data10 !== null)){
const err28 = {instancePath:instancePath+"/market_cards/" + i0+"/value",schemaPath:"#/properties/market_cards/items/properties/value/type",keyword:"type",params:{type: schema11.properties.market_cards.items.properties.value.type},message:"must be number,null"};
if(vErrors === null){
vErrors = [err28];
}
else {
vErrors.push(err28);
}
errors++;
}
}
if(data3.source_url !== undefined){
if(typeof data3.source_url !== "string"){
const err29 = {instancePath:instancePath+"/market_cards/" + i0+"/source_url",schemaPath:"#/properties/market_cards/items/properties/source_url/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err29];
}
else {
vErrors.push(err29);
}
errors++;
}
}
}
else {
const err30 = {instancePath:instancePath+"/market_cards/" + i0,schemaPath:"#/properties/market_cards/items/type",keyword:"type",params:{type: "object"},message:"must be object"};
if(vErrors === null){
vErrors = [err30];
}
else {
vErrors.push(err30);
}
errors++;
}
}
}
else {
const err31 = {instancePath:instancePath+"/market_cards",schemaPath:"#/properties/market_cards/type",keyword:"type",params:{type: "array"},message:"must be array"};
if(vErrors === null){
vErrors = [err31];
}
else {
vErrors.push(err31);
}
errors++;
}
}
if(data.assumptions !== undefined){
let data12 = data.assumptions;
if(data12 && typeof data12 == "object" && !Array.isArray(data12)){
if(data12.currency === undefined){
const err32 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/required",keyword:"required",params:{missingProperty: "currency"},message:"must have required property '"+"currency"+"'"};
if(vErrors === null){
vErrors = [err32];
}
else {
vErrors.push(err32);
}
errors++;
}
if(data12.one_time_cost_yuan === undefined){
const err33 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/required",keyword:"required",params:{missingProperty: "one_time_cost_yuan"},message:"must have required property '"+"one_time_cost_yuan"+"'"};
if(vErrors === null){
vErrors = [err33];
}
else {
vErrors.push(err33);
}
errors++;
}
if(data12.contribution_per_unit_yuan === undefined){
const err34 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/required",keyword:"required",params:{missingProperty: "contribution_per_unit_yuan"},message:"must have required property '"+"contribution_per_unit_yuan"+"'"};
if(vErrors === null){
vErrors = [err34];
}
else {
vErrors.push(err34);
}
errors++;
}
if(data12.active_incremental_units === undefined){
const err35 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/required",keyword:"required",params:{missingProperty: "active_incremental_units"},message:"must have required property '"+"active_incremental_units"+"'"};
if(vErrors === null){
vErrors = [err35];
}
else {
vErrors.push(err35);
}
errors++;
}
if(data12.expected_incremental_units === undefined){
const err36 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/required",keyword:"required",params:{missingProperty: "expected_incremental_units"},message:"must have required property '"+"expected_incremental_units"+"'"};
if(vErrors === null){
vErrors = [err36];
}
else {
vErrors.push(err36);
}
errors++;
}
if(data12.downside_incremental_units === undefined){
const err37 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/required",keyword:"required",params:{missingProperty: "downside_incremental_units"},message:"must have required property '"+"downside_incremental_units"+"'"};
if(vErrors === null){
vErrors = [err37];
}
else {
vErrors.push(err37);
}
errors++;
}
if(data12.currency !== undefined){
if("CNY" !== data12.currency){
const err38 = {instancePath:instancePath+"/assumptions/currency",schemaPath:"#/properties/assumptions/properties/currency/const",keyword:"const",params:{allowedValue: "CNY"},message:"must be equal to constant"};
if(vErrors === null){
vErrors = [err38];
}
else {
vErrors.push(err38);
}
errors++;
}
}
if(data12.evidence_id !== undefined){
let data14 = data12.evidence_id;
if(typeof data14 === "string"){
if(!pattern0.test(data14)){
const err39 = {instancePath:instancePath+"/assumptions/evidence_id",schemaPath:"#/properties/assumptions/properties/evidence_id/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err39];
}
else {
vErrors.push(err39);
}
errors++;
}
}
else {
const err40 = {instancePath:instancePath+"/assumptions/evidence_id",schemaPath:"#/properties/assumptions/properties/evidence_id/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err40];
}
else {
vErrors.push(err40);
}
errors++;
}
}
if(data12.sales_horizon !== undefined){
let data15 = data12.sales_horizon;
if(typeof data15 === "string"){
if(!pattern0.test(data15)){
const err41 = {instancePath:instancePath+"/assumptions/sales_horizon",schemaPath:"#/properties/assumptions/properties/sales_horizon/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err41];
}
else {
vErrors.push(err41);
}
errors++;
}
}
else {
const err42 = {instancePath:instancePath+"/assumptions/sales_horizon",schemaPath:"#/properties/assumptions/properties/sales_horizon/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err42];
}
else {
vErrors.push(err42);
}
errors++;
}
}
if(data12.kind !== undefined){
let data16 = data12.kind;
if(typeof data16 === "string"){
if(!pattern0.test(data16)){
const err43 = {instancePath:instancePath+"/assumptions/kind",schemaPath:"#/properties/assumptions/properties/kind/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err43];
}
else {
vErrors.push(err43);
}
errors++;
}
}
else {
const err44 = {instancePath:instancePath+"/assumptions/kind",schemaPath:"#/properties/assumptions/properties/kind/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err44];
}
else {
vErrors.push(err44);
}
errors++;
}
}
if(data12.launch_year !== undefined){
let data17 = data12.launch_year;
if(!(((typeof data17 == "number") && (!(data17 % 1) && !isNaN(data17))) && (isFinite(data17)))){
const err45 = {instancePath:instancePath+"/assumptions/launch_year",schemaPath:"#/properties/assumptions/properties/launch_year/type",keyword:"type",params:{type: "integer"},message:"must be integer"};
if(vErrors === null){
vErrors = [err45];
}
else {
vErrors.push(err45);
}
errors++;
}
}
if(data12.one_time_cost_yuan !== undefined){
let data18 = data12.one_time_cost_yuan;
if((typeof data18 == "number") && (isFinite(data18))){
if(data18 < 0 || isNaN(data18)){
const err46 = {instancePath:instancePath+"/assumptions/one_time_cost_yuan",schemaPath:"#/properties/assumptions/properties/one_time_cost_yuan/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"};
if(vErrors === null){
vErrors = [err46];
}
else {
vErrors.push(err46);
}
errors++;
}
}
else {
const err47 = {instancePath:instancePath+"/assumptions/one_time_cost_yuan",schemaPath:"#/properties/assumptions/properties/one_time_cost_yuan/type",keyword:"type",params:{type: "number"},message:"must be number"};
if(vErrors === null){
vErrors = [err47];
}
else {
vErrors.push(err47);
}
errors++;
}
}
if(data12.contribution_per_unit_yuan !== undefined){
let data19 = data12.contribution_per_unit_yuan;
if((typeof data19 == "number") && (isFinite(data19))){
if(data19 <= 0 || isNaN(data19)){
const err48 = {instancePath:instancePath+"/assumptions/contribution_per_unit_yuan",schemaPath:"#/properties/assumptions/properties/contribution_per_unit_yuan/exclusiveMinimum",keyword:"exclusiveMinimum",params:{comparison: ">", limit: 0},message:"must be > 0"};
if(vErrors === null){
vErrors = [err48];
}
else {
vErrors.push(err48);
}
errors++;
}
}
else {
const err49 = {instancePath:instancePath+"/assumptions/contribution_per_unit_yuan",schemaPath:"#/properties/assumptions/properties/contribution_per_unit_yuan/type",keyword:"type",params:{type: "number"},message:"must be number"};
if(vErrors === null){
vErrors = [err49];
}
else {
vErrors.push(err49);
}
errors++;
}
}
if(data12.active_incremental_units !== undefined){
let data20 = data12.active_incremental_units;
if(!(((typeof data20 == "number") && (!(data20 % 1) && !isNaN(data20))) && (isFinite(data20)))){
const err50 = {instancePath:instancePath+"/assumptions/active_incremental_units",schemaPath:"#/properties/assumptions/properties/active_incremental_units/type",keyword:"type",params:{type: "integer"},message:"must be integer"};
if(vErrors === null){
vErrors = [err50];
}
else {
vErrors.push(err50);
}
errors++;
}
if((typeof data20 == "number") && (isFinite(data20))){
if(data20 > 9007199254740991 || isNaN(data20)){
const err51 = {instancePath:instancePath+"/assumptions/active_incremental_units",schemaPath:"#/properties/assumptions/properties/active_incremental_units/maximum",keyword:"maximum",params:{comparison: "<=", limit: 9007199254740991},message:"must be <= 9007199254740991"};
if(vErrors === null){
vErrors = [err51];
}
else {
vErrors.push(err51);
}
errors++;
}
if(data20 < 0 || isNaN(data20)){
const err52 = {instancePath:instancePath+"/assumptions/active_incremental_units",schemaPath:"#/properties/assumptions/properties/active_incremental_units/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"};
if(vErrors === null){
vErrors = [err52];
}
else {
vErrors.push(err52);
}
errors++;
}
}
}
if(data12.expected_incremental_units !== undefined){
let data21 = data12.expected_incremental_units;
if(!(((typeof data21 == "number") && (!(data21 % 1) && !isNaN(data21))) && (isFinite(data21)))){
const err53 = {instancePath:instancePath+"/assumptions/expected_incremental_units",schemaPath:"#/properties/assumptions/properties/expected_incremental_units/type",keyword:"type",params:{type: "integer"},message:"must be integer"};
if(vErrors === null){
vErrors = [err53];
}
else {
vErrors.push(err53);
}
errors++;
}
if((typeof data21 == "number") && (isFinite(data21))){
if(data21 > 9007199254740991 || isNaN(data21)){
const err54 = {instancePath:instancePath+"/assumptions/expected_incremental_units",schemaPath:"#/properties/assumptions/properties/expected_incremental_units/maximum",keyword:"maximum",params:{comparison: "<=", limit: 9007199254740991},message:"must be <= 9007199254740991"};
if(vErrors === null){
vErrors = [err54];
}
else {
vErrors.push(err54);
}
errors++;
}
if(data21 < 0 || isNaN(data21)){
const err55 = {instancePath:instancePath+"/assumptions/expected_incremental_units",schemaPath:"#/properties/assumptions/properties/expected_incremental_units/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"};
if(vErrors === null){
vErrors = [err55];
}
else {
vErrors.push(err55);
}
errors++;
}
}
}
if(data12.downside_incremental_units !== undefined){
let data22 = data12.downside_incremental_units;
if(!(((typeof data22 == "number") && (!(data22 % 1) && !isNaN(data22))) && (isFinite(data22)))){
const err56 = {instancePath:instancePath+"/assumptions/downside_incremental_units",schemaPath:"#/properties/assumptions/properties/downside_incremental_units/type",keyword:"type",params:{type: "integer"},message:"must be integer"};
if(vErrors === null){
vErrors = [err56];
}
else {
vErrors.push(err56);
}
errors++;
}
if((typeof data22 == "number") && (isFinite(data22))){
if(data22 > 9007199254740991 || isNaN(data22)){
const err57 = {instancePath:instancePath+"/assumptions/downside_incremental_units",schemaPath:"#/properties/assumptions/properties/downside_incremental_units/maximum",keyword:"maximum",params:{comparison: "<=", limit: 9007199254740991},message:"must be <= 9007199254740991"};
if(vErrors === null){
vErrors = [err57];
}
else {
vErrors.push(err57);
}
errors++;
}
if(data22 < 0 || isNaN(data22)){
const err58 = {instancePath:instancePath+"/assumptions/downside_incremental_units",schemaPath:"#/properties/assumptions/properties/downside_incremental_units/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"};
if(vErrors === null){
vErrors = [err58];
}
else {
vErrors.push(err58);
}
errors++;
}
}
}
if(data12.sales_horizon_years !== undefined){
if(3 !== data12.sales_horizon_years){
const err59 = {instancePath:instancePath+"/assumptions/sales_horizon_years",schemaPath:"#/properties/assumptions/properties/sales_horizon_years/const",keyword:"const",params:{allowedValue: 3},message:"must be equal to constant"};
if(vErrors === null){
vErrors = [err59];
}
else {
vErrors.push(err59);
}
errors++;
}
}
if(data12.sales_basis !== undefined){
if("incremental_vs_carryover" !== data12.sales_basis){
const err60 = {instancePath:instancePath+"/assumptions/sales_basis",schemaPath:"#/properties/assumptions/properties/sales_basis/const",keyword:"const",params:{allowedValue: "incremental_vs_carryover"},message:"must be equal to constant"};
if(vErrors === null){
vErrors = [err60];
}
else {
vErrors.push(err60);
}
errors++;
}
}
if(data12.min_net_yuan !== undefined){
let data25 = data12.min_net_yuan;
if((typeof data25 == "number") && (isFinite(data25))){
if(data25 < 0 || isNaN(data25)){
const err61 = {instancePath:instancePath+"/assumptions/min_net_yuan",schemaPath:"#/properties/assumptions/properties/min_net_yuan/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"};
if(vErrors === null){
vErrors = [err61];
}
else {
vErrors.push(err61);
}
errors++;
}
}
else {
const err62 = {instancePath:instancePath+"/assumptions/min_net_yuan",schemaPath:"#/properties/assumptions/properties/min_net_yuan/type",keyword:"type",params:{type: "number"},message:"must be number"};
if(vErrors === null){
vErrors = [err62];
}
else {
vErrors.push(err62);
}
errors++;
}
}
}
else {
const err63 = {instancePath:instancePath+"/assumptions",schemaPath:"#/properties/assumptions/type",keyword:"type",params:{type: "object"},message:"must be object"};
if(vErrors === null){
vErrors = [err63];
}
else {
vErrors.push(err63);
}
errors++;
}
}
if(data.brief_outline !== undefined){
let data26 = data.brief_outline;
if(Array.isArray(data26)){
if(data26.length > 4){
const err64 = {instancePath:instancePath+"/brief_outline",schemaPath:"#/properties/brief_outline/maxItems",keyword:"maxItems",params:{limit: 4},message:"must NOT have more than 4 items"};
if(vErrors === null){
vErrors = [err64];
}
else {
vErrors.push(err64);
}
errors++;
}
if(data26.length < 4){
const err65 = {instancePath:instancePath+"/brief_outline",schemaPath:"#/properties/brief_outline/minItems",keyword:"minItems",params:{limit: 4},message:"must NOT have fewer than 4 items"};
if(vErrors === null){
vErrors = [err65];
}
else {
vErrors.push(err65);
}
errors++;
}
const len1 = data26.length;
for(let i1=0; i1<len1; i1++){
let data27 = data26[i1];
if(typeof data27 === "string"){
if(!pattern0.test(data27)){
const err66 = {instancePath:instancePath+"/brief_outline/" + i1,schemaPath:"#/properties/brief_outline/items/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""};
if(vErrors === null){
vErrors = [err66];
}
else {
vErrors.push(err66);
}
errors++;
}
}
else {
const err67 = {instancePath:instancePath+"/brief_outline/" + i1,schemaPath:"#/properties/brief_outline/items/type",keyword:"type",params:{type: "string"},message:"must be string"};
if(vErrors === null){
vErrors = [err67];
}
else {
vErrors.push(err67);
}
errors++;
}
}
}
else {
const err68 = {instancePath:instancePath+"/brief_outline",schemaPath:"#/properties/brief_outline/type",keyword:"type",params:{type: "array"},message:"must be array"};
if(vErrors === null){
vErrors = [err68];
}
else {
vErrors.push(err68);
}
errors++;
}
}
}
else {
const err69 = {instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"};
if(vErrors === null){
vErrors = [err69];
}
else {
vErrors.push(err69);
}
errors++;
}
validate10.errors = vErrors;
return errors === 0;
}
