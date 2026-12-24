// Phone landscape menu draft from PR #201, applied only to the lab copy. Real index.html stays as it is.
// Every swap must fit exactly once, so a change in the game that breaks this draft stops the build.
export function applyPhoneMenu(html) {
  const swap = (from, to, what) => {
    const n = html.split(from).length - 1;
    if (n !== 1) throw new Error(`lab phone menu: "${what}" found ${n} times in index.html, expected 1`);
    html = html.replace(from, () => to);
  };
  const after = (mark, add, what) => swap(mark, mark + add, what);

  after('#bcDock .ic{width:20px;height:20px;flex:none}\n', '#shopBank,#setFsRow{display:none}\n#setFsRow[hidden]{display:none!important}\n#bcDock [data-p="pMulti"]{display:flex!important}\n', 'dock icon rule');

  swap(
    '    grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);column-gap:10px;',
    '    grid-template-columns:auto minmax(0,1fr);grid-template-rows:minmax(0,1fr);column-gap:10px;',
    'phone menu 1 row'
  );
  swap(
    '    grid-column:1;grid-row:1 / span 2;width:76px;min-height:0;',
    '    grid-column:1;grid-row:1;width:76px;min-height:0;',
    'phone dock full height'
  );
  swap(
    '  #menu > #bcDock button{min-height:0;padding:2px;font-size:12px;letter-spacing:.03em;background:#0a0a18cc;border-color:#ffffff1a;border-radius:10px}\n  #menu > #bcDock button.on{background:var(--sel-tint);border-color:var(--c)}\n  #menu > #bcChrome{\n    grid-column:-2 / -1;grid-row:1;grid-template-columns:minmax(0,1fr) auto;\n    padding:2px 0 4px;background:none;border:0\n  }\n  #menu > #bcChrome .brand{display:none}\n  #menu > #bcChrome #bcScreen{justify-self:start;max-width:100%;font-size:18px}\n  #menu > #bcChrome .cr{font-size:13px}\n  #menu#menu#menu > .card{grid-column:-2 / -1;grid-row:2;width:100%!important;max-width:none;margin:0;padding:0}',
    '  #menu > #bcDock button{min-height:0;padding:2px;font-size:10px;letter-spacing:.02em;background:#0a0a18cc;border-color:#ffffff1a;border-radius:10px;white-space:nowrap}\n  #menu > #bcDock button span{white-space:nowrap;overflow:hidden;max-width:100%}\n  #menu > #bcDock button.phonly{display:flex!important}\n  #menu > #bcDock button.on{background:var(--sel-tint);border-color:var(--c)}\n  #menu > #bcChrome{display:none}\n  #menu#menu#menu > .card{grid-column:-2 / -1;grid-row:1;width:100%!important;max-width:none;margin:0;padding:0}\n  #setFsRow:not([hidden]){display:flex}\n  #setFsRow[hidden]{display:none!important}',
    'phone chrome hide + dock labels'
  );

  swap(
    '  #menu #pShop .shoplayout{grid-template-columns:minmax(0,1fr);grid-template-rows:42px minmax(0,1fr);gap:8px}\n  #menu #pShop #shopTabs{\n    flex-direction:row;',
    '  #menu #pShop .shoplayout{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:42px minmax(0,1fr);gap:8px}\n  #menu #pShop #shopBank{\n    grid-column:2;grid-row:1;display:flex!important;align-items:center;margin:0;padding:0 8px;\n    color:var(--l);font-weight:800;font-size:13px;letter-spacing:.04em;white-space:nowrap\n  }\n  #menu #pShop #shopTabs{\n    grid-column:1;grid-row:1;\n    flex-direction:row;',
    'phone shop bank layout'
  );
  swap(
    '  #menu #pShop :is(#shopFeat,#shop){grid-column:1;grid-row:2}',
    '  #menu #pShop :is(#shopFeat,#shop){grid-column:1 / -1;grid-row:2}',
    'phone shop tiles span'
  );

  swap(
    '      <div class="shoplayout">\n        <div class="feat" id="shopFeat"></div>',
    '      <div class="shoplayout">\n        <p class="bank phonly" id="shopBank">0 STYLE</p>\n        <div class="feat" id="shopFeat"></div>',
    'shop bank markup'
  );
  after(
    '            <div class="row"><span>Hide Room Key (Streamer Mode)</span><div class="seg"><button type="button" id="hideRoomBtn">Off</button></div></div>\n',
    '            <div class="row" id="setFsRow" hidden><span>Fullscreen</span><div class="seg"><button type="button" id="setFs">Off</button></div></div>\n',
    'settings fullscreen row'
  );
  after(
    '    <button type="button" data-p="pProfile"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span>ME</span></button>\n',
    '    <button type="button" data-p="pSettings" class="phonly" aria-label="Settings"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg><span>SETTINGS</span></button>\n',
    'dock SETTINGS button'
  );

  after(
    "  if ($('bcBank')) $('bcBank').textContent = bank.toLocaleString() + ' STYLE';\n",
    "  if ($('shopBank')) $('shopBank').textContent = bank.toLocaleString() + ' STYLE';\n",
    'drawChrome shop bank'
  );

  swap(
    `  const btn = document.getElementById('bcFs');
  const sync = () => {
    if (!btn) return;
    const show = canFs && !standalone() && landPhone();
    btn.hidden = !show;
    btn.classList.toggle('avail', show);
    btn.setAttribute('aria-label', isFs() ? 'Exit fullscreen' : 'Fullscreen');
    btn.title = isFs() ? 'Exit fullscreen' : 'Fullscreen';
  };`,
    `  const btn = document.getElementById('bcFs');
  const setBtn = document.getElementById('setFs');
  const setRow = document.getElementById('setFsRow');
  const phoneLand = () => { try { return matchMedia('(max-height:519px) and (min-width:680px)').matches; } catch (e) { return false; } };
  const toggleFs = () => {
    if (!canFs) return;
    if (isFs()) { try { const r = exit && exit.call(document); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
    else window.bcEnterFs(true);
  };
  const sync = () => {
    const show = canFs && !standalone() && landPhone();
    if (btn) {
      btn.hidden = !show;
      btn.classList.toggle('avail', show);
      btn.setAttribute('aria-label', isFs() ? 'Exit fullscreen' : 'Fullscreen');
      btn.title = isFs() ? 'Exit fullscreen' : 'Fullscreen';
    }
    if (setRow) setRow.hidden = !(canFs && !standalone() && phoneLand());
    if (setBtn) {
      setBtn.textContent = isFs() ? 'On' : 'Off';
      setBtn.classList.toggle('on', isFs());
      setBtn.setAttribute('aria-pressed', isFs() ? 'true' : 'false');
    }
  };`,
    'fullscreen sync'
  );
  swap(
    `  if (btn) btn.addEventListener('click', () => {
    if (!canFs) return;
    if (isFs()) { try { const r = exit && exit.call(document); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
    else window.bcEnterFs(true);
  });`,
    `  if (btn) btn.addEventListener('click', toggleFs);
  if (setBtn) setBtn.addEventListener('click', toggleFs);`,
    'fullscreen click'
  );

  after('</body>', `<script>
{
  const lab = document.getElementById('lab'), back = document.getElementById('labBack');
  if (lab) lab.hidden = true;
  if (back) {
    back.hidden = false;
    back.addEventListener('click', e => { e.stopImmediatePropagation(); location.href = 'index.html'; }, true);
  }
}
</script>
`, 'phone menu boot');

  return html;
}
