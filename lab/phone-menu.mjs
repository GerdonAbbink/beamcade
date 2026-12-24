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

  swap(
    '<button type="button" class="chip" data-ptab="looks">Looks &amp; Loadout</button>',
    '<button type="button" class="chip" data-ptab="looks">Kit &amp; Loadout</button>',
    'profile looks tab label'
  );
  swap(
    '<section class="psec" id="secLooks"><h3 class="hrow"><span>Looks</span>',
    '<section class="psec" id="secLooks"><h3 class="hrow"><span>Kit</span>',
    'profile looks heading'
  );
  swap(
    '<section class="psec" id="secLoadout"><h3>Equipped loadout</h3>',
    '<section class="psec" id="secLoadout"><h3>Current loadout</h3>',
    'profile loadout heading'
  );
  swap(
    'STYLE BANK ${bank.toLocaleString()}',
    'STYLE ${bank.toLocaleString()}',
    'profile style label'
  );
  swap(
    "tile(bank.toLocaleString(), 'Style to spend', 'bank')",
    "tile(bank.toLocaleString(), 'Style', 'bank')",
    'profile style tile'
  );

  after('#menu #pPause #pdiff button,#menu #pPause #ptrainDiff button{min-height:40px}\n}', `
@media (max-height:519px) and (min-width:680px){
  /* play: Play is 1/3 of the right column; level card is 1/4 of the left */
  #menu:not(.over) #pMain .hero{grid-template-rows:minmax(0,1.5fr) minmax(0,1.5fr) minmax(0,1fr)}
  #menu:not(.over) #pMain #play{flex:0 0 33.333%;min-height:0;height:auto}
  #menu:not(.over) #pMain :is(#homeMode,#navCustom){flex:1 1 0}

  /* online: taller host / key / join; drop the player + loadout row */
  #pMulti .mpact .btn,#pMulti #lobbyCode{min-height:56px;font-size:16px;padding:8px 12px}
  #mpPlayerRow{display:none!important}

  /* me: centered sidebar, kit + loadout stacked, glow not clipped */
  #menu #profTabs .chip{justify-content:center;text-align:center;align-items:center}
  #menu #pProfile[data-ptab="looks"] .pbody{
    grid-template-columns:128px minmax(0,1fr);
    grid-template-rows:minmax(0,1fr) minmax(0,3fr);
    overflow:visible
  }
  #menu #pProfile[data-ptab="looks"] #profTabs{grid-row:1 / span 2;height:100%}
  #menu #pProfile[data-ptab="looks"] #secLoadout{
    grid-column:2;grid-row:1;padding:6px 10px 8px;overflow:visible;
    display:flex;flex-direction:column;min-height:0
  }
  #menu #pProfile[data-ptab="looks"] #secLoadout > h3{
    display:block!important;margin:0 0 4px!important;flex:none;
    font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--c)
  }
  #menu #pProfile[data-ptab="looks"] #loadout{
    flex:1 1 auto;min-height:0;
    grid-template-columns:repeat(6,minmax(0,1fr));
    grid-template-rows:minmax(0,1fr);
    height:auto;align-content:stretch;gap:6px
  }
  #menu #pProfile[data-ptab="looks"] #loadout div{
    min-width:0;overflow:hidden;display:flex;flex-direction:column;justify-content:center;padding:4px 6px
  }
  #menu #pProfile[data-ptab="looks"] #loadout b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
  #menu #pProfile[data-ptab="looks"] #secLooks{
    grid-column:2;grid-row:2;overflow:visible;padding:8px 10px 10px;
    display:flex;flex-direction:column;min-height:0
  }
  #menu #pProfile[data-ptab="looks"] #secLooks > h3{margin:0 0 6px!important;flex:none}
  #menu #pProfile[data-ptab="looks"] #lookCats{
    display:grid!important;grid-template-columns:repeat(8,minmax(0,1fr));
    gap:4px;padding:4px 2px;margin:0;flex:none;overflow:visible
  }
  #menu #pProfile[data-ptab="looks"] #lookCats .chip{
    min-height:36px;padding:2px 2px;font-size:10px;letter-spacing:0;justify-content:center;width:100%
  }
  #pProfile[data-ptab="looks"] #lookCats,
  #pProfile[data-ptab="looks"] #looks,
  #pProfile[data-ptab="looks"] #looks .cat,
  #pProfile[data-ptab="looks"] #looks .chips{overflow:visible}
  #menu #pProfile[data-ptab="looks"] #looks{
    flex:1 1 auto;min-height:0;display:flex;flex-direction:column
  }
  #menu #pProfile[data-ptab="looks"] #looks{
    overflow:visible;padding:4px 6px 8px
  }
  #menu #pProfile[data-ptab="looks"] #looks .cat{
    flex:1 1 auto;min-height:0;display:flex;flex-direction:row;flex-wrap:wrap;align-content:flex-start;align-items:stretch;gap:8px
  }
  #menu #pProfile[data-ptab="looks"] #looks .cat .prev,
  #menu #pProfile[data-ptab="looks"] #looks .cat .prev.big{
    flex:1 0 100%;min-height:56px;max-height:64px;height:64px;width:100%;aspect-ratio:auto
  }
  #menu #pProfile[data-ptab="looks"] #looks .chips{
    flex:1 1 auto;display:flex;flex-wrap:wrap;align-content:flex-start;
    gap:8px;padding:6px 4px;margin:0;overflow:visible;min-width:0
  }
  #menu #pProfile[data-ptab="looks"] #looks .chip{
    min-height:40px;padding:6px 12px;font-size:13px;justify-content:center;width:auto;flex:0 1 auto
  }
  #pProfile #xsRow{display:none!important}

  /* medals / badges: readable wrap grid, vertical scroll */
  #pProfile[data-ptab="medals"] #medalGrid{
    grid-template-columns:repeat(3,minmax(0,1fr));
    grid-template-rows:none;
    grid-auto-flow:row;
    grid-auto-columns:auto;
    overflow-x:hidden;overflow-y:auto;
    scroll-snap-type:none;
    padding:4px
  }
  #pProfile[data-ptab="medals"] #medalGrid button{min-height:52px;padding:6px 4px}
  #pProfile[data-ptab="medals"] #medalGrid button div:last-child{
    white-space:normal;overflow:visible;text-overflow:unset;font-size:11px!important;line-height:1.2
  }
  #pProfile[data-ptab="medals"] #badges ul{
    grid-template-columns:repeat(2,minmax(0,1fr));
    grid-template-rows:none;
    grid-auto-flow:row;
    grid-auto-columns:auto;
    overflow-x:hidden;overflow-y:auto;
    scroll-snap-type:none
  }
  #pProfile[data-ptab="medals"] #badges li{font-size:12px;padding:8px 6px;min-height:40px}
  #pProfile[data-ptab="medals"] #badges li b{
    font-size:12px;white-space:normal;overflow:visible;text-overflow:unset
  }

  /* settings: centered tabs; audio segs keep a border */
  #menu #pSettings #setTabs .chip{justify-content:center;text-align:center;align-items:center}
  #pSettings .pane[data-pane="audio"] .seg{border:1px solid #ffffff33}
  #pSettings .pane[data-pane="audio"] .seg button{border:1px solid #ffffff33}
}
`, 'phone layout tweaks');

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
