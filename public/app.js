(() => {
'use strict';
const DEMO = location.protocol === 'file:';
const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const moShort=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const BRL = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const WHOLE_BRL = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0,minimumFractionDigits:0});
const $ = id=>document.getElementById(id);
const money = n => BRL.format(Number(n)||0);
const round = n => Math.round((Number(n)||0)*100)/100;
const cents = n => Math.round((Number(n)||0)*100);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateKey=(y,m)=>`${y}-${String(m).padStart(2,'0')}`;
const dateLabel=key=>{const [y,m]=key.split('-').map(Number);return `${monthNames[m-1]} de ${y}`};
const statusLabels={pago:'Pago',pendente:'Pendente',atrasado:'Atrasado',cancelado:'Cancelado',isento:'—'};
const today=new Date();
let data={schema:1,months:{}};
let currentMonth='2026-10',view='dashboard',editId=null,historyYear=2026,revision=0;
let saveTimeout=null,saving=false,mutation=0,saveTrigger=0,toastTimeout=null;
let selectedIds=new Set(),selectionMonth=currentMonth;
const stateKey='foz-finance-v1';
function toast(msg){$('toast').textContent=msg;$('toast').classList.remove('hidden');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').classList.add('hidden'),3800)}
function syncStatus(label,color='ok'){$('syncLabel').textContent=label;$('syncDot').className=`sync-dot ${color}`}
function sanitize(input){
 if(!input || typeof input!=='object' || !input.months || typeof input.months!=='object' || Array.isArray(input.months)) throw Error('Formato inválido: não encontrei os meses.');
 const output={schema:1,months:{}}; let totalRows=0;
 for(const [key,rows] of Object.entries(input.months)){
  if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(key)||!Array.isArray(rows))continue;
  output.months[key]=rows.slice(0,400).map((r,i)=>{
   if(!r || typeof r!=='object')return null;
   const total=Math.max(0,round(r.total)),otavio=Math.max(0,round(r.otavio)),giu=Math.max(0,round(r.giu));
   const validStatus=s=>['pago','pendente','atrasado','cancelado','isento'].includes(s)?s:'pendente';
   return {id:String(r.id||`${key}-${i}-${crypto.randomUUID?.()||i}`),name:String(r.name||'Despesa').slice(0,150),day:Number(r.day)>=1&&Number(r.day)<=31?Math.trunc(Number(r.day)):0,dayLabel:String(r.dayLabel||'').slice(0,20),total,otavio,giu,statusOtavio:otavio?validStatus(r.statusOtavio):'isento',statusGiu:giu?validStatus(r.statusGiu):'isento',payment:String(r.payment||'').slice(0,200),note:String(r.note||'').slice(0,300),recurring:Boolean(r.recurring),inferredTotal:Boolean(r.inferredTotal),sourceSheet:String(r.sourceSheet||'').slice(0,30),originMonth:String(r.originMonth||'').slice(0,7),originId:String(r.originId||'').slice(0,200)};
  }).filter(Boolean);totalRows+=output.months[key].length;
 }
 if(totalRows>6000)throw Error('Arquivo com registros demais.');
 return output;
}
function getRows(key=currentMonth){return data.months[key]||[]}
function ensureSelectionMonth(){if(selectionMonth!==currentMonth){selectedIds.clear();selectionMonth=currentMonth}}
function currentVisibleCheckboxes(table){return [...table.querySelectorAll('input[data-select-id]')]}
function refreshBulkSelection(){
 ensureSelectionMonth();
 for(const scope of ['dashboard','accounts']){
  const table=$(scope==='dashboard'?'dashboardRows':'accountsRows');
  const inputs=currentVisibleCheckboxes(table);
  inputs.forEach(box=>{box.checked=selectedIds.has(box.dataset.selectId);box.closest('tr')?.classList.toggle('row-selected',box.checked)});
  const master=table.querySelector('[data-select-all]');
  if(master){const count=inputs.filter(b=>b.checked).length;master.checked=inputs.length>0&&count===inputs.length;master.indeterminate=count>0&&count<inputs.length}
  const bar=$(scope==='dashboard'?'dashboardSelection':'accountsSelection');
  const countEl=bar.querySelector('[data-selection-count]');
  const remove=bar.querySelector('[data-delete-selected]');
  const n=selectedIds.size;
  countEl.textContent=n?`${n} selecionada${n===1?'':'s'}`:'Selecione as despesas para excluir';
  remove.disabled=n===0;
  remove.querySelector('span').textContent=n?`Excluir ${n}`:'Excluir selecionadas';
 }
}
function setCheckedItem(id,checked){
 ensureSelectionMonth();
 if(!getRows().some(r=>r.id===id))return;
 if(checked)selectedIds.add(id);else selectedIds.delete(id);
 refreshBulkSelection();
}
function selectVisibleRows(master){
 ensureSelectionMonth();
 const table=master.closest('.table-wrap');
 if(!table)return;
 for(const box of currentVisibleCheckboxes(table)){
  if(master.checked)selectedIds.add(box.dataset.selectId);else selectedIds.delete(box.dataset.selectId);
 }
 refreshBulkSelection();
}
function deleteSelected(){
 ensureSelectionMonth();
 const ids=new Set(getRows().filter(r=>selectedIds.has(r.id)).map(r=>r.id));
 if(!ids.size)return;
 const n=ids.size;
 if(!confirm(`Excluir ${n} despesa${n===1?'':'s'} de ${dateLabel(currentMonth)}?\n\nEsta ação afeta somente este mês e não altera outros meses.`))return;
 data.months[currentMonth]=getRows().filter(r=>!ids.has(r.id));
 selectedIds.clear();markDirty();render();toast(`${n} despesa${n===1?' excluída':'s excluídas'} deste mês.`);
}

function lastMonth(){return Object.keys(data.months).sort().at(-1)||dateKey(today.getFullYear(),today.getMonth()+1)}
function setView(target){view=target;for(const b of document.querySelectorAll('[data-view]'))b.classList.toggle('is-active',b.dataset.view===view);for(const name of ['dashboard','contas','historico','config'])$(`${name}View`).classList.toggle('hidden',name!==view);const titles={dashboard:['Visão geral','As contas da casa em um só lugar.'],contas:['Contas do mês','Gerencie cada vencimento, valor e pagamento.'],historico:['Histórico anual','Evolução dos gastos ao longo do tempo.'],config:['Dados e backup','Importação, segurança e exportação dos registros.']};$('pageTitle').textContent=titles[view][0];$('pageSubtitle').textContent=titles[view][1];$('crumb').textContent=titles[view][0];render()}
function getMetric(rows){let total=0,ot=0,gi=0,paid=0,pending=0,paidOt=0,paidGi=0,warnings=0;for(const r of rows){total+=r.total;ot+=r.otavio;gi+=r.giu;const po=r.statusOtavio==='pago'?r.otavio:0,pg=r.statusGiu==='pago'?r.giu:0;paid+=po+pg;paidOt+=po;paidGi+=pg;pending+=(r.statusOtavio==='pendente'||r.statusOtavio==='atrasado'?r.otavio:0)+(r.statusGiu==='pendente'||r.statusGiu==='atrasado'?r.giu:0);if(Math.abs(cents(r.total)-cents(r.otavio)-cents(r.giu))>2)warnings++}return{total:round(total),ot:round(ot),gi:round(gi),paid:round(paid),pending:round(pending),paidOt:round(paidOt),paidGi:round(paidGi),warnings}}
function render(){
 ensureSelectionMonth();
 $('displayMonth').textContent=dateLabel(currentMonth);$('monthIndicator').textContent=`${getRows().length} despesas`;$('completeMonthBtn').classList.toggle('hidden',!Object.hasOwn(data.months,currentMonth));
 if(view==='dashboard')renderDashboard(); if(view==='contas')renderAccounts();if(view==='historico')renderHistory();
}
function nearestPending(rows){const pending=rows.filter(r=>r.day>0&&((r.otavio>0&&['pendente','atrasado'].includes(r.statusOtavio))||(r.giu>0&&['pendente','atrasado'].includes(r.statusGiu))));if(!pending.length)return null;const [year,month]=currentMonth.split('-').map(Number);const current=dateKey(today.getFullYear(),today.getMonth()+1);pending.sort((a,b)=>a.day-b.day);if(currentMonth===current)return pending.find(r=>r.day>=today.getDate())||pending[0];return pending[0]}
function renderDashboard(){const rows=getRows(),m=getMetric(rows);$('kpiTotal').textContent=money(m.total);$('kpiPaid').textContent=money(m.paid);$('kpiPending').textContent=money(m.pending);$('kpiPaidDesc').textContent=m.total?`${Math.min(100,Math.round(100*m.paid/m.total))}% do total previsto`:'Nenhum pagamento';$('kpiPendingDesc').textContent=`${rows.filter(r=>['pendente','atrasado'].includes(r.statusOtavio)&&r.otavio||['pendente','atrasado'].includes(r.statusGiu)&&r.giu).length} conta(s) com pendências`;
 const next=nearestPending(rows);$('kpiNext').textContent=next?`Dia ${String(next.day).padStart(2,'0')}`:'—';$('kpiNextDesc').textContent=next?next.name:'Nenhum vencimento pendente';
 $('otTotal').textContent=money(m.ot);$('giuTotal').textContent=money(m.gi);$('otPaid').textContent=`Pago: ${money(m.paidOt)}`;$('giuPaid').textContent=`Pago: ${money(m.paidGi)}`;const mx=Math.max(m.ot,m.gi,1);$('otBar').style.width=`${100*m.ot/mx}%`;$('giuBar').style.width=`${100*m.gi/mx}%`;$('splitWarning').textContent=m.warnings?`${m.warnings} rateio(s) do Excel têm divergência histórica. Clique em Editar para corrigir.`:'Divisão atualizada automaticamente conforme os valores de cada pessoa.';
 const y=Number(currentMonth.slice(0,4)),month=Number(currentMonth.slice(5)),last=[];for(let off=5;off>=0;off--){const d=new Date(y,month-1-off,15);const key=dateKey(d.getFullYear(),d.getMonth()+1);last.push({key,name:moShort[d.getMonth()],sum:getMetric(getRows(key)).total})}renderMonthlyChart(last);
 const visible=[...rows].sort(sortByPayerAndDue);$('dashboardRows').innerHTML=visible.length?tableHtml(visible):emptyHtml();$('dashboardCount').textContent=`${visible.length} ${visible.length===1?'despesa':'despesas'}`;$('dashboardFooter').innerHTML=visible.length?`<span class="footer-count">Exibindo todas as ${visible.length} despesas deste mês</span><div class="footer-totals"><div class="footer-total-row"><span>Total</span><strong>${money(m.total)}</strong></div><div class="footer-total-row"><span>Otávio</span><strong>${money(m.ot)}</strong></div><div class="footer-total-row"><span>Giu</span><strong>${money(m.gi)}</strong></div></div>`:'';refreshBulkSelection();
}
// CSP-safe chart: style attributes interpolated into innerHTML are blocked by
// the Worker's `style-src 'self'` policy. CSSOM assignments below are permitted.
// Keep the existing chart nodes for live, smoothly interpolated value changes.
function renderMonthlyChart(months){
 const chart=$('miniChart');
 const same=chart.children.length===months.length && months.every((m,i)=>chart.children[i]?.dataset.month===m.key);
 if(!same){
  chart.innerHTML=months.map(m=>`<div class="bar-column" data-month="${m.key}"><span class="bar-value"></span><div class="bar-box"><div class="bar" role="img"></div></div><span class="bar-month">${m.name}</span></div>`).join('');
 }
 const highest=Math.max(0,...months.map(m=>m.sum));
 months.forEach((m,i)=>{
  const column=chart.children[i];
  const bar=column.querySelector('.bar');
  // px instead of %: absolute chart height works identically in Safari/iOS.
  const height=highest && m.sum>0 ? Math.max(4,Math.round(145*m.sum/highest)) : 0;
  bar.style.height=`${height}px`;
  bar.classList.toggle('current',m.key===currentMonth);
  bar.setAttribute('aria-label',`${dateLabel(m.key)}: ${money(m.sum)}`);
  column.querySelector('.bar-value').textContent=m.sum?WHOLE_BRL.format(m.sum):'—';
  column.title=`${dateLabel(m.key)}: ${money(m.sum)}`;
 });
}
function setupChartAnimations(){
 const elements=document.querySelectorAll('.chart-panel, .couple-panel');
 // First visibility triggers one animation per panel per page load; future
 // month/amount edits only animate the new heights and widths.
 if(!('IntersectionObserver' in window)){
  elements.forEach(e=>e.classList.add('chart-revealed'));
  return;
 }
 const observer=new IntersectionObserver(entries=>{
  entries.forEach(entry=>{
   if(entry.isIntersecting){entry.target.classList.add('chart-revealed');observer.unobserve(entry.target)}
  });
 },{threshold:0.18});
 elements.forEach(e=>observer.observe(e));
}
function sortDue(a,b){return(a.day||32)-(b.day||32)||a.name.localeCompare(b.name,'pt-BR')}
// A coluna de rateio define somente a posição visual. Não altera pagamentos nem dados.
// Compartilhadas primeiro; só Otávio depois; só Giu por último.
// Em cada faixa, os vencimentos permanecem em ordem crescente.
function payerGroup(r){const ot=cents(r.otavio)>0,gi=cents(r.giu)>0;return ot&&!gi?1:gi&&!ot?2:0}
function sortByPayerAndDue(a,b){return payerGroup(a)-payerGroup(b)||sortDue(a,b)}
function statusSelect(r,person){const key=person==='otavio'?'statusOtavio':'statusGiu';const amount=r[person];return `<select aria-label="Situação ${person} para ${esc(r.name)}" data-status-person="${person}" data-id="${esc(r.id)}" class="status-select ${esc(amount? r[key]:'isento')}" ${amount<=0?'disabled':''}>${Object.keys(statusLabels).filter(s=>s!=='isento'||amount<=0).map(s=>`<option ${r[key]===s||s==='isento'&&amount<=0?'selected':''} value="${s}">${statusLabels[s]}</option>`).join('')}</select>`}
function tableHtml(rows){return `<div class="table-wrap"><table class="account-table"><thead><tr><th class="selection-cell"><input type="checkbox" data-select-all aria-label="Selecionar todas as despesas exibidas" title="Selecionar todas"></th><th>Venc.</th><th>Despesa</th><th class="right">Valor total</th><th class="right">Otávio</th><th>Situação</th><th class="right">Giu</th><th>Situação</th><th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr class="${[i>0&&payerGroup(rows[i-1])!==payerGroup(r)?'payer-separator':'',selectedIds.has(r.id)?'row-selected':''].filter(Boolean).join(' ')}"><td class="selection-cell"><input type="checkbox" data-select-id="${esc(r.id)}" aria-label="Selecionar ${esc(r.name)}" ${selectedIds.has(r.id)?'checked':''}></td><td class="date">${r.day?String(r.day).padStart(2,'0'):'—'}</td><td class="name">${esc(r.name)}${Math.abs(cents(r.total)-cents(r.otavio)-cents(r.giu))>2?'<span class="diff-alert">Rateio antigo divergente</span>':''}</td><td class="right amount">${money(r.total)}</td><td class="right person-money">${money(r.otavio)}</td><td>${statusSelect(r,'otavio')}</td><td class="right person-money">${money(r.giu)}</td><td>${statusSelect(r,'giu')}</td><td><button class="edit-btn" data-edit-id="${esc(r.id)}"><svg class="ui-icon " aria-hidden="true" focusable="false"><use href="#ic-edit"></use></svg> Editar</button></td></tr>`).join('')}</tbody></table></div>`}
function emptyHtml(){return `<div class="empty-state"><b>Nenhuma despesa neste mês</b><p>Você pode cadastrar a primeira despesa ou criar o mês copiando contas recorrentes.</p><button data-action="add" class="primary-btn"><svg class="ui-icon " aria-hidden="true" focusable="false"><use href="#ic-plus"></use></svg> Adicionar despesa</button> <button data-action="create" class="soft-btn">Criar mês</button></div>`}
function renderAccounts(){const search=$('searchBox').value.trim().toLocaleLowerCase('pt-BR');const stat=$('statusFilter').value;const list=getRows().filter(r=>r.name.toLocaleLowerCase('pt-BR').includes(search)&& (stat==='all'||r.statusOtavio===stat||r.statusGiu===stat)).sort(sortByPayerAndDue);$('accountsRows').innerHTML=list.length?tableHtml(list):emptyHtml();const metrics=getMetric(list);$('accountsFooter').innerHTML=`<span class="footer-count">${list.length} lançamento(s)</span><div class="footer-totals"><div class="footer-total-row"><span>Total</span><strong>${money(metrics.total)}</strong></div><div class="footer-total-row"><span>Otávio</span><strong>${money(metrics.ot)}</strong></div><div class="footer-total-row"><span>Giu</span><strong>${money(metrics.gi)}</strong></div></div>`;refreshBulkSelection()}
function renderHistory(){const years=[...new Set(Object.keys(data.months).map(s=>Number(s.slice(0,4))).concat([Number(currentMonth.slice(0,4))]))].sort((a,b)=>b-a);if(!years.includes(historyYear))historyYear=years[0]||2026;$('historyYear').innerHTML=years.map(y=>`<option value="${y}" ${y===historyYear?'selected':''}>${y}</option>`).join('');const months=Array.from({length:12},(_,i)=>({m:i+1,key:dateKey(historyYear,i+1),label:monthNames[i],metric:getMetric(getRows(dateKey(historyYear,i+1)))}));const annual=months.reduce((sum,x)=>sum+x.metric.total,0);const active=months.filter(m=>getRows(m.key).length);$('yearSummary').innerHTML=`<div class="year-stat"><small>Despesa anual</small><strong>${money(annual)}</strong></div><div class="year-stat"><small>Média mensal (meses registrados)</small><strong>${money(active.length?annual/active.length:0)}</strong></div><div class="year-stat"><small>Meses com lançamentos</small><strong>${active.length} / 12</strong></div>`;$('historyRows').innerHTML=months.map(m=>`<div class="history-item"><strong>${m.label}</strong><span>${money(m.metric.total)}</span><span class="muted">${getRows(m.key).length} conta(s)</span><button class="edit-btn" data-goto="${m.key}">Abrir</button></div>`).join('')}
function markDirty(){mutation++;syncStatus(DEMO?'Salvo neste navegador':'Salvando…',DEMO?'ok':'');if(DEMO){localStorage.setItem(stateKey,JSON.stringify(data));return;}clearTimeout(saveTimeout);saveTimeout=setTimeout(persist,430)}
async function persist(){if(DEMO)return;if(saving){return}saving=true;const stamp=mutation;const copy=JSON.stringify(data);try{const response=await fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({revision,state:JSON.parse(copy)})});if(response.status===409){syncStatus('Conflito entre dispositivos','bad');toast('Outro dispositivo alterou os dados. Exporte um backup antes de atualizar a página.');return}if(response.status===401){showLogin();return}if(!response.ok)throw Error(`Erro ${response.status}`);const body=await response.json();revision=body.revision;if(mutation===stamp){syncStatus('Sincronizado na nuvem');}else{syncStatus('Salvando…')}}catch(e){console.error(e);syncStatus('Falha ao sincronizar','bad');toast('Não foi possível salvar na nuvem. Verifique a conexão.')}finally{saving=false;if(mutation!==stamp && $('syncDot').classList.contains('ok')===false){setTimeout(persist,350)}}}
function shiftMonth(offset){const[y,m]=currentMonth.split('-').map(Number);const date=new Date(y,m-1+offset,10);currentMonth=dateKey(date.getFullYear(),date.getMonth()+1);render()}
function changeStatus(id,person,value){const r=getRows().find(x=>x.id===id);if(!r||!r[person])return;r[person==='otavio'?'statusOtavio':'statusGiu']=value;markDirty();render()}
function setSplitPreset(type){document.querySelectorAll('[data-split]').forEach(x=>x.classList.toggle('active',x.dataset.split===type));const t=cents($('itemTotal').value)/100;let o=0;if(type==='half')o=Math.floor(cents(t)/2)/100;if(type==='otavio')o=t;if(type==='giu')o=0;$('itemOtavio').value=o.toFixed(2);$('itemGiu').value=round(t-o).toFixed(2);refreshShareStatus()}
function refreshShareStatus(){for(const [person,id] of [['Ot','itemOtavio'],['Giu','itemGiu']]){const select=$(`itemStatus${person}`),zero=cents($(id).value)===0;if(zero){if(select.value!=='cancelado')select.value='pendente';select.disabled=true}else select.disabled=false}}
function syncShare(changed){const total=Math.max(0,cents($('itemTotal').value)),value=Math.max(0,Math.min(total,cents(changed==='otavio' ? $('itemOtavio').value : $('itemGiu').value)));if(changed==='otavio'){$('itemOtavio').value=(value/100).toFixed(2);$('itemGiu').value=((total-value)/100).toFixed(2)}else{$('itemGiu').value=(value/100).toFixed(2);$('itemOtavio').value=((total-value)/100).toFixed(2)}document.querySelectorAll('[data-split]').forEach(x=>x.classList.remove('active'));if(value===0)document.querySelector(`[data-split="${changed==='otavio'?'giu':'otavio'}"]`).classList.add('active');else if(value===total)document.querySelector(`[data-split="${changed}"]`).classList.add('active');else if(Math.abs(2*value-total)<=1)document.querySelector('[data-split="half"]').classList.add('active');refreshShareStatus()}
function onTotalChange(){const newTotal=Math.max(0,cents($('itemTotal').value));const oldTotal=cents($('itemOtavio').value)+cents($('itemGiu').value);const prevOt=cents($('itemOtavio').value);let ot;if(oldTotal<=0)ot=Math.floor(newTotal/2);else if(prevOt<=0)ot=0;else if(prevOt===oldTotal)ot=newTotal;else ot=Math.round(newTotal*prevOt/oldTotal);$('itemOtavio').value=(ot/100).toFixed(2);$('itemGiu').value=((newTotal-ot)/100).toFixed(2);refreshShareStatus()}
function openItem(id=null){const item=id?getRows().find(r=>r.id===id):null;editId=item?.id||null;$('modalTitle').textContent=item?'Editar despesa':'Nova despesa';$('modalEyebrow').textContent=dateLabel(currentMonth).toUpperCase();$('itemName').value=item?.name||'';$('itemDay').value=item?.day||'';$('itemTotal').value=Number(item?.total||0).toFixed(2);$('itemOtavio').value=Number(item?.otavio||0).toFixed(2);$('itemGiu').value=Number(item?.giu||0).toFixed(2);$('itemStatusOt').value=item?.statusOtavio==='isento'?'pendente':item?.statusOtavio||'pendente';$('itemStatusGiu').value=item?.statusGiu==='isento'?'pendente':item?.statusGiu||'pendente';$('itemPayment').value=item?.payment||'';$('itemRecurring').checked=item?.recurring??true;$('deleteItemBtn').classList.toggle('hidden',!item);document.querySelectorAll('[data-split]').forEach(x=>x.classList.remove('active'));$('modalOverlay').classList.remove('hidden');refreshShareStatus();$('itemName').focus()}
function closeModal(){$('modalOverlay').classList.add('hidden')}
function saveItem(evt){evt.preventDefault();const total=Math.max(0,cents($('itemTotal').value)),ot=Math.max(0,Math.min(total,cents($('itemOtavio').value))),gi=total-ot;if(!$('itemName').value.trim()){toast('Informe a descrição.');return;}const day=Number($('itemDay').value||0);if(day!==0&&(day<1||day>31)){toast('O vencimento deve estar entre 1 e 31.');return;}if(!editId&&getRows().length>=400){toast('Limite de 400 despesas por mês atingido.');return;}const row={id:editId||`new-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,name:$('itemName').value.trim(),day,dayLabel:'',total:total/100,otavio:ot/100,giu:gi/100,statusOtavio:ot>0?$('itemStatusOt').value:'isento',statusGiu:gi>0?$('itemStatusGiu').value:'isento',payment:$('itemPayment').value.trim(),note:'',recurring:$('itemRecurring').checked,inferredTotal:false};const previous=editId?getRows().find(r=>r.id===editId):null;if(previous){row.originMonth=previous.originMonth||'';row.originId=previous.originId||''}if(!data.months[currentMonth])data.months[currentMonth]=[];const idx=data.months[currentMonth].findIndex(r=>r.id===editId);if(idx>=0)data.months[currentMonth][idx]=row;else data.months[currentMonth].push(row);markDirty();closeModal();render();toast('Despesa salva com sucesso.')}
function openMonthModal(requested=null){
 // A click event may be passed by the ordinary "Criar mês" button.
 const key=typeof requested==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(requested)?requested:null;
 const[y,m]=(key||currentMonth).split('-').map(Number),date=key?new Date(y,m-1,1):new Date(y,m,1);
 $('newMonthNum').innerHTML=monthNames.map((n,i)=>`<option value="${i+1}">${n}</option>`).join('');
 $('newMonthNum').value=String(date.getMonth()+1);
 $('newMonthYear').value=String(date.getFullYear());
 $('monthModal').classList.remove('hidden');
 renderCloneSelection();
}
function monthFromForm(){return dateKey(Number($('newMonthYear').value),Number($('newMonthNum').value))}
function priorCalendarMonth(key){const [y,m]=key.split('-').map(Number),d=new Date(y,m-2,15);return dateKey(d.getFullYear(),d.getMonth()+1)}
function normalizedExpenseName(name){return String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR')}
// Match each existing account at most once. For new copies, provenance is exact;
// older v9 copies fall back to description + due day, then unique description.
// Amount is deliberately excluded: editing a value must not create a duplicate.
function presentSourceIds(sourceRows,targetRows,sourceKey){
 const used=new Set(),present=new Set();
 const assign=(test)=>{for(const r of sourceRows){if(present.has(r.id))continue;const pos=targetRows.findIndex((t,i)=>!used.has(i)&&test(r,t));if(pos>=0){present.add(r.id);used.add(pos)}}};
 assign((r,t)=>t.originMonth===sourceKey&&t.originId===r.id);
 assign((r,t)=>normalizedExpenseName(r.name)===normalizedExpenseName(t.name)&&Number(r.day||0)===Number(t.day||0));
 const sourceNames=new Map(),targetNames=new Map();
 for(const r of sourceRows){const n=normalizedExpenseName(r.name);sourceNames.set(n,(sourceNames.get(n)||0)+1)}
 for(const t of targetRows){const n=normalizedExpenseName(t.name);targetNames.set(n,(targetNames.get(n)||0)+1)}
 assign((r,t)=>{const n=normalizedExpenseName(r.name);return n===normalizedExpenseName(t.name)&&sourceNames.get(n)===1&&targetNames.get(n)===1});
 return present;
}
function renderCloneSelection(){
 const year=Number($('newMonthYear').value),m=Number($('newMonthNum').value);
 if(year<2020||year>2099||m<1||m>12){$('cloneList').innerHTML='<p class="clone-empty">Escolha um mês e ano válidos.</p>';$('cloneSourceInfo').textContent='';$('cloneSelectedCount').textContent='0 selecionadas';$('cloneSubmitBtn').disabled=true;return;}
 const target=dateKey(year,m),exists=Object.hasOwn(data.months,target),source=priorCalendarMonth(target),items=[...getRows(source)].sort(sortByPayerAndDue);
 const already=exists?presentSourceIds(items,getRows(target),source):new Set(),available=items.filter(r=>!already.has(r.id));
 $('newMonthTitle').textContent=exists?'Completar mês':'Criar mês';
 $('clonePickerTitle').textContent=exists?'Escolha as contas que faltam':'Escolha as contas para copiar';
 $('cloneSubmitBtn').textContent=exists?'Adicionar selecionadas':'Criar mês';
 $('cloneAvulsaBtn').classList.toggle('hidden',!exists);
 $('cloneHint').textContent=exists?'Somente as contas selecionadas que ainda faltam serão adicionadas. Contas existentes não serão substituídas, mesmo se seus valores, vencimentos ou pagamentos tiverem sido alterados.':'Somente as contas marcadas serão copiadas. Os valores e vencimentos permanecem; situações voltam a pendente e os pagamentos antigos são limpos. Depois você pode adicionar contas avulsas.';
 $('cloneSourceInfo').textContent=`Do mês anterior: ${dateLabel(source)}${exists?` · ${available.length} ${available.length===1?'disponível':'disponíveis'}, ${already.size} já no mês`:''}`;
 $('cloneList').innerHTML=items.length?items.map(r=>{const has=already.has(r.id);return `<label class="clone-option ${has?'clone-existing':''}"><input type="checkbox" data-clone-id="${esc(r.id)}" ${has?'disabled':r.recurring?'checked':''}><span class="clone-day">${r.day?String(r.day).padStart(2,'0'):'—'}</span><span class="clone-name">${esc(r.name)}${has?'<small class="clone-already">Já no mês</small>':''}</span><strong class="clone-amount">${money(r.total)}</strong></label>`}).join(''):
 (exists?'<p class="clone-empty">O mês anterior não tem despesas para copiar. Você ainda pode adicionar uma conta avulsa.</p>':'<p class="clone-empty">Nenhuma despesa encontrada no mês anterior. Você pode criar o mês vazio e adicionar contas avulsas depois.</p>');
 $('selectAllClone').disabled=!available.length;
 $('selectNoneClone').disabled=!available.length;
 if(exists&&!available.length&&items.length){$('cloneSourceInfo').textContent=`Do mês anterior: ${dateLabel(source)} · Todas as contas já estão neste mês`}
 updateCloneCount();
}
function updateCloneCount(){
 const boxes=[...$('cloneList').querySelectorAll('[data-clone-id]:not(:disabled)')],count=boxes.filter(x=>x.checked).length;
 $('cloneSelectedCount').textContent=`${count} de ${boxes.length} ${boxes.length===1?'disponível':'disponíveis'}`;
 $('cloneSubmitBtn').disabled=Object.hasOwn(data.months,monthFromForm())&&count===0;
}
function cloneExpense(r,key,source){return {...r,
 id:`${key}-${crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2)}`,
 statusOtavio:r.otavio>0?'pendente':'isento',statusGiu:r.giu>0?'pendente':'isento',
 payment:'',note:'',inferredTotal:false,sourceSheet:'',originMonth:source,originId:r.id
}}
function createMonth(evt){
 evt.preventDefault();
 const key=monthFromForm();
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(key)){toast('Escolha um mês e ano válidos.');return;}
 const existed=Object.hasOwn(data.months,key),source=priorCalendarMonth(key),from=getRows(source);
 const checked=new Set([...$('cloneList').querySelectorAll('input[data-clone-id]:checked:not(:disabled)')].map(x=>x.dataset.cloneId));
 // Revalidate duplicates at save time, not only when the modal was first opened.
 const present=existed?presentSourceIds(from,getRows(key),source):new Set();
 const insert=from.filter(r=>checked.has(r.id)&&!present.has(r.id)).map(r=>cloneExpense(r,key,source));
 if(existed&&!insert.length){toast('Nenhuma conta nova selecionada. As existentes foram preservadas.');renderCloneSelection();return;}
 if(getRows(key).length+insert.length>400){toast('Limite de 400 despesas por mês atingido.');return;}
 if(!existed)data.months[key]=[];
 data.months[key].push(...insert);
 currentMonth=key;selectedIds.clear();selectionMonth=key;$('monthModal').classList.add('hidden');
 markDirty();setView('contas');toast(existed?`${insert.length} despesa${insert.length===1?' adicionada':'s adicionadas'} em ${dateLabel(key)}. Nenhuma conta existente foi alterada.`:`Mês criado com ${insert.length} despesas. Adicione avulsas quando quiser.`);
}
function addAvulsaFromMonthModal(){
 const key=monthFromForm();
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(key))return;
 currentMonth=key;selectedIds.clear();selectionMonth=key;$('monthModal').classList.add('hidden');
 setView('contas');openItem();
}
function exportJson(){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});download(blob,'FinancePY_Backup_'+currentMonth+'.json')}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}
function exportCsv(){const fields=['Vencimento','Despesa','Valor total','Otavio','Situacao Otavio','Giu','Situacao Giu','Pagamento','Recorrente'];const encode=v=>'"'+String(v??'').replaceAll('"','""')+'"';const raw=[fields,...getRows().map(r=>[r.day||r.dayLabel||'',r.name,r.total,r.otavio,r.statusOtavio,r.giu,r.statusGiu,r.payment,r.recurring?'Sim':'Não'])].map(row=>row.map(encode).join(';')).join('\r\n');download(new Blob(['\ufeff'+raw],{type:'text/csv;charset=utf-8'}),`FinancePY_${currentMonth}.csv`)}
async function importJson(file){if(!file)return;try{if(file.size>5_000_000)throw Error('Arquivo maior que 5 MB.');const parsed=sanitize(JSON.parse(await file.text()));const n=Object.values(parsed.months).reduce((a,rows)=>a+rows.length,0);if(!confirm(`Importar ${n} despesas de ${Object.keys(parsed.months).length} meses? Isso SUBSTITUIRÁ os registros atuais. Exporte um backup antes, se necessário.`))return;data=parsed;currentMonth=lastMonth();selectedIds.clear();selectionMonth=currentMonth;markDirty();setView('dashboard');toast(`Importação concluída: ${n} despesas.`)}catch(err){toast(`Erro na importação: ${err.message}`)}finally{$('importFile').value=''}}
function showLogin(){$('authScreen').classList.remove('hidden');$('appShell').classList.add('hidden');$('loginError').textContent='';$('loginMode').textContent=DEMO?'Demonstração local · seus dados ficam neste navegador.':'Conexão protegida · dados sincronizados entre aparelhos.'}
function showApp(){$('authScreen').classList.add('hidden');$('appShell').classList.remove('hidden');setView('dashboard')}
async function loadRemote(){const response=await fetch('/api/state',{credentials:'same-origin'});if(response.status===401){showLogin();return}if(!response.ok)throw Error('Não foi possível ler o banco de dados.');const state=await response.json();revision=state.revision||0;data=sanitize(state.state||{schema:1,months:{}});currentMonth=lastMonth();syncStatus('Sincronizado na nuvem');showApp()}
async function logIn(evt){evt.preventDefault();const pin=$('accessPin').value;$('loginError').textContent='';if(DEMO){if(pin!=='1001'){$('loginError').textContent='Senha incorreta.';return}sessionStorage.setItem('foz-demo-auth','ok');const stored=localStorage.getItem(stateKey);data=sanitize(stored?JSON.parse(stored):window.FOZ_EMBEDDED_SEED||{schema:1,months:{}});currentMonth=lastMonth();syncStatus('Salvo neste navegador');showApp();return}
 try{const response=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({pin})});if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||'Senha incorreta.')}await loadRemote();$('accessPin').value=''}catch(err){$('loginError').textContent=err.message||'Não foi possível entrar.'}}
async function logout(){if(!DEMO)await fetch('/api/logout',{method:'POST',credentials:'same-origin'}).catch(()=>{});sessionStorage.removeItem('foz-demo-auth');showLogin()}
function setup(){
 setupChartAnimations();
 $('loginForm').addEventListener('submit',logIn);$('logoutBtn').addEventListener('click',logout);
 document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
 $('addItemTop').addEventListener('click',()=>openItem());
 for(const btn of document.querySelectorAll('[data-add-inline]'))btn.addEventListener('click',()=>openItem());
 document.querySelectorAll('[data-delete-selected]').forEach(btn=>btn.addEventListener('click',deleteSelected));$('prevMonth').addEventListener('click',()=>shiftMonth(-1));$('nextMonth').addEventListener('click',()=>shiftMonth(1));$('monthPickerBtn').addEventListener('click',openMonthModal);$('createMonthBtn').addEventListener('click',openMonthModal);$('completeMonthBtn').addEventListener('click',()=>openMonthModal(currentMonth));
 document.addEventListener('click',evt=>{const edit=evt.target.closest('[data-edit-id]');if(edit){openItem(edit.dataset.editId);return}const goto=evt.target.closest('[data-goto]');if(goto){currentMonth=goto.dataset.goto;setView('contas');return}const action=evt.target.closest('[data-action]');if(action){action.dataset.action==='add'?openItem():openMonthModal()}});
 document.addEventListener('change',evt=>{
  const box=evt.target.closest('input[data-select-id]');if(box){setCheckedItem(box.dataset.selectId,box.checked);return}
  const all=evt.target.closest('input[data-select-all]');if(all){selectVisibleRows(all);return}
  const clone=evt.target.closest('input[data-clone-id]');if(clone){updateCloneCount();return}
  const el=evt.target.closest('[data-status-person]');if(el)changeStatus(el.dataset.id,el.dataset.statusPerson,el.value);
 });
 $('searchBox').addEventListener('input',renderAccounts);$('statusFilter').addEventListener('change',renderAccounts);$('historyYear').addEventListener('change',e=>{historyYear=Number(e.target.value);renderHistory()});
 $('closeModal').addEventListener('click',closeModal);$('cancelItemBtn').addEventListener('click',closeModal);$('modalOverlay').addEventListener('click',e=>{if(e.target===$('modalOverlay'))closeModal()});$('itemForm').addEventListener('submit',saveItem);
 $('deleteItemBtn').addEventListener('click',()=>{if(!editId||!confirm('Excluir esta despesa somente deste mês?'))return;data.months[currentMonth]=getRows().filter(x=>x.id!==editId);selectedIds.delete(editId);markDirty();closeModal();render();toast('Despesa excluída deste mês.')});
 for(const b of document.querySelectorAll('[data-split]'))b.addEventListener('click',()=>setSplitPreset(b.dataset.split));$('itemTotal').addEventListener('input',onTotalChange);$('itemOtavio').addEventListener('input',()=>syncShare('otavio'));$('itemGiu').addEventListener('input',()=>syncShare('giu'));
 $('newMonthNum').addEventListener('change',renderCloneSelection);
 $('newMonthYear').addEventListener('change',renderCloneSelection);
 $('selectAllClone').addEventListener('click',()=>{$('cloneList').querySelectorAll('[data-clone-id]:not(:disabled)').forEach(x=>x.checked=true);updateCloneCount()});
 $('selectNoneClone').addEventListener('click',()=>{$('cloneList').querySelectorAll('[data-clone-id]:not(:disabled)').forEach(x=>x.checked=false);updateCloneCount()});$('cloneAvulsaBtn').addEventListener('click',addAvulsaFromMonthModal);
 $('monthModalClose').addEventListener('click',()=>$('monthModal').classList.add('hidden'));$('monthModal').addEventListener('click',e=>{if(e.target===$('monthModal'))$('monthModal').classList.add('hidden')});$('newMonthForm').addEventListener('submit',createMonth);
 $('exportBtn').addEventListener('click',exportJson);$('csvBtn').addEventListener('click',exportCsv);$('importBtn').addEventListener('click',()=>$('importFile').click());$('importFile').addEventListener('change',e=>importJson(e.target.files[0]));$('recurringBtn').addEventListener('click',openMonthModal);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();$('monthModal').classList.add('hidden')}});
}
async function init(){setup();showLogin();if(DEMO){if(sessionStorage.getItem('foz-demo-auth')==='ok'){const stored=localStorage.getItem(stateKey);data=sanitize(stored?JSON.parse(stored):window.FOZ_EMBEDDED_SEED||{schema:1,months:{}});currentMonth=lastMonth();syncStatus('Salvo neste navegador');showApp()}return}
 try{const result=await fetch('/api/me',{credentials:'same-origin'});if(result.ok)await loadRemote()}catch(e){$('loginError').textContent='Servidor indisponível. Verifique a implantação.'}}
init();
})();
