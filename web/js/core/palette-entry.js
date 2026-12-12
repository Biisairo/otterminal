async function paletteOpen(app){
  if(app.isMobile) return;
  await Screens.load('palette');
  if(!app.cmdPalette) app.cmdPalette=new CommandPalette(app);
  app.cmdPalette.open();
}

function paletteBind(app){
  const b=document.getElementById('palette-btn');
  if(b) b.addEventListener('click',()=>paletteOpen(app));
}
