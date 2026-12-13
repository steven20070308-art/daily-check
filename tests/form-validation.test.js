import test from 'node:test';
import assert from 'node:assert/strict';
import { showFormFieldError } from '../src/ui/formValidation.js';
import { t } from '../src/domain/localization.js';

test('field validation inserts an alert under the field, scrolls to it, and focuses it', () => {
  const messages=[];
  const errorNodes=[];
  const field={
    querySelector:()=>errorNodes[0]||null,
    append:(node)=>errorNodes.push(node),
  };
  const input={
    closest:(selector)=>selector==='.field'?field:null,
    setAttribute:(name,value)=>messages.push([name,value]),
    scrollIntoView:(options)=>messages.push(['scroll',options.block]),
    focus:()=>messages.push(['focus',true]),
  };
  const form={elements:{namedItem:()=>input}};
  const documentRef={createElement:(tag)=>({tag,setAttribute(name,value){this[name]=value;}})};
  const message=t('decay-warning-validation',{days:14},'en');
  assert.equal(showFormFieldError(form,'warningDays',message,documentRef),true);
  assert.equal(errorNodes[0].textContent,message);
  assert.equal(errorNodes[0].role,'alert');
  assert.deepEqual(messages,[['aria-invalid','true'],['scroll','center'],['focus',true]]);
  assert.match(message,/Warning days must be less than decay days/);
});
