// Shared, explicit fictional mandate effects. No free-text judicial opinion is inferred.
export const HIERARCHY_EFFECTS={
 'Reopen for new trial':'Set aside current final decisions and schedule a new trial',
 'Reopen for new determination':'Set aside current final decisions and return for a new ruling',
 'Reinstate original decision':'Re-enter the originally appealed trial decision',
 'Enter directed verdict':'Enter a binding criminal or municipal verdict',
 'Enter directed civil determination':'Enter the specified civil, family or probate determination and relief',
 'Order resentencing':'Retain the current conviction and set aside its sentence',
 'Return to Court of Appeals':'Reopen the intermediate appellate review; defer trial disposition',
 'Preserve current trial record':'Leave the original case and operative trial determinations unchanged'
};
export const hierarchyChangingOutcomes=['Reversed','Modified','Remanded','Affirmed in part'];
export const HIERARCHY_TRIAL_TEMPLATES=['criminal-verdict','civil-verdict','family-determination','probate-determination','judgment','sentencing','case-dismissal','case-closure-order','remand-order'];
export const hierarchyScope=(docs,caseId)=>docs.filter(d=>d.caseId===caseId&&d.state==='Issued'&&!d.supersededById&&HIERARCHY_TRIAL_TEMPLATES.includes(d.templateId)).sort((a,b)=>a.id.localeCompare(b.id)).map(d=>({id:d.id,version:d.version,number:d.documentNumber,templateId:d.templateId}));
export const hierarchyScopeKey=rows=>JSON.stringify(rows.map(r=>[r.id,r.version]).sort((a,b)=>a[0].localeCompare(b[0])));
export function hierarchyText(p){
 return 'BINDING HIERARCHY DIRECTION — '+p.rootCaseId+'\nIntermediate appeal: '+p.intermediateCaseId+'\nEffect: '+p.effect+'.\nCurrent trial instruments reviewed: '+(p.scope.map(d=>d.number).join(', ')||'None')+'.\n'+(p.disposition?'Directed disposition: '+p.disposition+'.\n':'')+'Instructions: '+p.details;
}
