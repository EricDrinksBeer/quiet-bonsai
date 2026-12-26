// All the plain-language choices in the game. Names are written for someone who has never played a game before.

// leaf: size of one sprig (units, 1 = 10cm), per: sprigs per leafy twig, up: how strongly sprigs reach upward,
// spread: randomness of sprig direction, trans: how much light glows through, rough: leaf shine
export const SPECIES = [
  { id:'pine', form:{a:-12,b:10}, name:'Black Pine', note:'Strong and evergreen. The classic bonsai.', style:'informal', pot:['rectangle','brown'],
    bark:{u:2,v:.55,tint:[.82,.80,.78],bump:1.8,sat:.4}, twig:[.36,.26,.17], stiff:1.25,
    leaf:{size:.33,per:4.2,up:.75,spread:.45,trans:.25,rough:.62,gain:.82}, r:1.12, ramify:.8, evergreen:true, jin:true },
  { id:'juniper', form:{a:-8,b:14}, name:'Juniper', note:'Soft green clouds and twisting silver wood.', style:'windswept', pot:['oval','terracotta'],
    bark:{u:2,v:.45,bump:1.2,tint:[1.08,.86,.74]}, twig:[.38,.25,.16], stiff:1.1,
    leaf:{size:.29,per:5,up:.6,spread:.6,trans:.22,rough:.6,gain:1.1}, r:1.1, ramify:1, evergreen:true, jin:true },
  { id:'maple', form:{a:12,b:42,fan:1.08}, name:'Japanese Maple', note:'Lacy leaves that turn fiery red in autumn.', style:'informal', pot:['oval','sky'], season:'autumn',
    bark:{u:2,v:.5,bump:.7,tint:[1,.95,.88]}, twig:[.42,.24,.17], stiff:.9,
    leaf:{size:.34,per:4.2,up:.25,spread:.7,trans:.75,rough:.5,gain:1.05}, r:.95, ramify:1 },
  { id:'cherry', form:{a:15,b:40,n:-2}, name:'Cherry Blossom', note:'Clouds of pale pink flowers each spring.', style:'informal', pot:['oval','cream'], season:'spring',
    bark:{u:2,v:.6,bump:.8,tint:[.86,.72,.66]}, twig:[.34,.2,.16], stiff:.95,
    leaf:{size:.28,per:2.4,up:.4,spread:.75,trans:.65,rough:.45,gain:1.05}, flower:{tex:'flower_cherry',size:.27,per:4.6,petal:12,seasons:{spring:1}}, r:1, ramify:1 },
  { id:'elm', form:{a:10,b:40,zig:1.4}, name:'Chinese Elm', note:'Tiny leaves, very forgiving. Lovely for beginners.', style:'broom', pot:['rectangle','celadon'],
    bark:{u:2,v:.5,bump:1,tint:[1,.94,.88]}, twig:[.4,.29,.2], stiff:.95,
    leaf:{size:.27,per:5,up:.5,spread:.65,trans:.55,rough:.42,gain:1.08}, r:1, ramify:1.1 },
  { id:'ficus', form:{a:5,b:30,s:1.12}, name:'Ficus', note:'Glossy leaves and a grand, thick trunk.', style:'informal', pot:['rectangle','cobalt'],
    bark:{u:2,v:.7,bump:.6,tint:[1,.97,.93]}, twig:[.45,.38,.3], stiff:1.1,
    leaf:{size:.3,per:4.6,up:.45,spread:.7,trans:.4,rough:.25,gain:1.0}, r:1.35, ramify:1, evergreen:true, tender:true },
  { id:'azalea', form:{a:0,b:25,dens:1.15}, name:'Azalea', note:'Covered in bright pink flowers.', style:'informal', pot:['mokko','moss'], season:'spring',
    bark:{u:2,v:.6,bump:.6,tint:[1,.88,.78]}, twig:[.45,.32,.22], stiff:.95,
    leaf:{size:.25,per:4.4,up:.6,spread:.6,trans:.45,rough:.5,gain:1.05}, flower:{tex:'flower_azalea',size:.25,per:1.6,petal:13,seasons:{spring:1,summer:.35}}, r:1.1, ramify:1.1, evergreen:true },
  { id:'wisteria', form:{a:10,b:25,tip:-.42}, name:'Wisteria', note:'Long lavender flowers that sway in the breeze.', style:'slanting', pot:['round','cream'], season:'spring',
    bark:{u:2,v:.5,bump:1,tint:[1,.94,.86]}, twig:[.42,.31,.22], stiff:.85,
    leaf:{size:.33,per:2.8,up:.15,spread:.75,trans:.65,rough:.5,gain:1.05}, flower:{tex:'flower_wisteria',size:.62,per:.62,petal:14,hang:true,seasons:{spring:1}}, r:1, ramify:.75 },
  { id:'ginkgo', form:{a:35,b:65,s:.72,n:1}, name:'Ginkgo', note:'Little fan leaves, pure gold in autumn.', style:'formal', pot:['drum','black'], season:'autumn',
    bark:{u:2,v:.5,bump:1,tint:[1,.95,.88]}, twig:[.46,.38,.29], stiff:1,
    leaf:{size:.31,per:4,up:.55,spread:.65,trans:.7,rough:.5,gain:1.1}, r:1.05, ramify:.9 },
  { id:'bougainvillea', form:{a:5,b:32,tip:-.05}, name:'Bougainvillea', note:'Sunny magenta colour, like a holiday.', style:'semicascade', pot:['round','terracotta'], season:'summer',
    bark:{u:2,v:.6,bump:.9,tint:[1,.93,.84]}, twig:[.42,.33,.23], stiff:.9,
    leaf:{size:.28,per:3.2,up:.35,spread:.75,trans:.55,rough:.5,gain:1.05}, flower:{tex:'flower_bougainvillea',size:.28,per:2.6,petal:15,seasons:{spring:.7,summer:1,autumn:.6,winter:.25}}, r:1, ramify:1, tender:true },
  { id:'apple', form:{a:10,b:35}, name:'Crab Apple', note:'White blossom, then tiny red apples.', style:'informal', pot:['mokko','celadon'], season:'autumn',
    bark:{u:2,v:.6,bump:.9,tint:[1,.92,.85]}, twig:[.38,.26,.2], stiff:1,
    leaf:{size:.29,per:3.8,up:.35,spread:.7,trans:.6,rough:.45,gain:1.05}, flower:{tex:'flower_blossom',size:.26,per:3.2,petal:12,seasons:{spring:1}},
    fruit:{tex:'flower_apple',size:.25,per:.19,hang:true,seasons:{summer:.35,autumn:1,winter:.4}}, r:1.05, ramify:1 },
  { id:'olive', form:{a:15,b:45,zig:1.25}, name:'Olive', note:'Silvery leaves and an ancient, gnarled trunk.', style:'slanting', pot:['bowl','stone'],
    bark:{u:2,v:.5,bump:1.2,tint:[1,.97,.92]}, twig:[.5,.45,.38], stiff:1.05,
    leaf:{size:.31,per:4,up:.5,spread:.65,trans:.35,rough:.5,gain:1.05}, r:1.35, ramify:.95, evergreen:true, jin:true },
];
export const speciesById = id => SPECIES.find(s=>s.id===id)||SPECIES[0];

export const STYLES = [
  { id:'informal',  name:'Gentle Curves', jp:'Moyogi',     note:'A soft S-shaped trunk. The most loved shape.' },
  { id:'formal',    name:'Tall and Straight', jp:'Chokkan', note:'Upright and dignified, like a forest giant.' },
  { id:'slanting',  name:'Leaning', jp:'Shakan',           note:'Leaning as if reaching for the sun.' },
  { id:'windswept', name:'Windswept', jp:'Fukinagashi',    note:'Shaped by years of sea wind.' },
  { id:'semicascade',name:'Half Waterfall', jp:'Han-kengai',note:'Reaching out sideways over the pot.' },
  { id:'cascade',   name:'Waterfall', jp:'Kengai',         note:'Tumbling down like a tree on a cliff.' },
  { id:'broom',     name:'Round Crown', jp:'Hokidachi',    note:'A neat, full dome like a village oak.' },
  { id:'literati',  name:'Slender', jp:'Bunjin',           note:'A thin, graceful trunk with a few leaves on top.' },
  { id:'twin',      name:'Two Together', jp:'Sokan',       note:'Two trunks side by side, like a couple.' },
  { id:'forest',    name:'Little Forest', jp:'Yose-ue',    note:'A small grove of trees in a wide tray.' },
];

export const SEASONS = [
  { id:'spring', name:'Spring', note:'Fresh leaves and blossom' },
  { id:'summer', name:'Summer', note:'Full and green' },
  { id:'autumn', name:'Autumn', note:'Red, orange and gold' },
  { id:'winter', name:'Winter', note:'Bare branches, quiet snow' },
];

// tint: [colour A, colour B, strength]; sprigs vary between A and B
const G=(a,b,s)=>({a,b,s});
export const LEAF_COLOURS = [
  { id:'natural', name:'Natural' },
  { id:'fresh',   name:'Fresh Green', t:G('#8fbf3c','#b5d04e',.75) },
  { id:'deep',    name:'Deep Green',  t:G('#2f6b35','#46803a',.75) },
  { id:'blue',    name:'Blue Green',  t:G('#4f8c7c','#6fa58c',.75) },
  { id:'silver',  name:'Silver',      t:G('#9fb3a0','#bccab4',.8) },
  { id:'lime',    name:'Lime',        t:G('#b8cf35','#d6df58',.8) },
  { id:'gold',    name:'Gold',        t:G('#f0b51c','#ffd23f',.92) },
  { id:'orange',  name:'Orange',      t:G('#e8741c','#f6a22c',.92) },
  { id:'red',     name:'Red',         t:G('#c4231c','#e2512a',.94) },
  { id:'burgundy',name:'Burgundy',    t:G('#7a1c2b','#9c2f36',.92) },
  { id:'pink',    name:'Pink',        t:G('#ea8fae','#f6bccb',.95) },
  { id:'purple',  name:'Purple',      t:G('#7e4a86','#a06aa6',.92) },
];
const SEASON_TINT = {
  spring:{ _:G('#8fbf44','#b3d162',.45) , evergreen:G('#6fa044','#86b352',.3) },
  summer:{ _:null },
  autumn:{ _:G('#d9641c','#eeb02c',.92), maple:G('#c21f16','#ea5a1e',.95), ginkgo:G('#f2b20f','#ffd94a',.95), cherry:G('#d2521e','#ec9a34',.92),
           elm:G('#d8941e','#ecc240',.9), wisteria:G('#d9ac22','#eed058',.9), apple:G('#d2741e','#e8b03a',.72), bougainvillea:G('#a9b53a','#c9c04a',.5), evergreen:G('#5f7a3c','#7c8c44',.25) },
  winter:{ _:G('#a5683a','#b98850',.9), bougainvillea:G('#7d7a3c','#94703c',.6), evergreen:G('#4a6a4a','#5f7d55',.3) },
};
export function leafTint(sp, season, colour, own){
  if(colour==='photo' && own) return own;
  if(colour && colour!=='natural') return LEAF_COLOURS.find(c=>c.id===colour)?.t || null;
  const s=SEASON_TINT[season]||SEASON_TINT.summer;
  return (sp.id in s)? s[sp.id] : (sp.evergreen && s.evergreen!==undefined ? s.evergreen : s._);
}
// how full the tree is in each season
export function seasonFullness(sp, season){
  if(sp.evergreen) return season==='winter' ? .95 : 1;
  if(season==='winter') return sp.tender ? .55 : 0;
  if(season==='spring') return sp.id==='cherry' ? .22 : sp.id==='wisteria'||sp.id==='apple' ? .6 : .9;
  return 1;
}

export const SCENES = [
  { id:'garden',  name:'Moss Garden',   sun:'#ffe9c8', sunI:3.3, env:.62, envTint:'#eef3e2', expo:1.0, table:'#ffffff', motes:'pollen' },
  { id:'mist',    name:'Misty Mountains',sun:'#f2ebe2',sunI:2.3, env:.85, envTint:'#e6edf2', expo:1.0, table:'#e8e6e4', motes:'none' },
  { id:'tearoom', name:'Tea Room',      sun:'#ffe0b0', sunI:3.0, env:.6, envTint:'#ffeed8', expo:1.0, table:'#fff1e0', motes:'dust' },
  { id:'pond',    name:'Sunset Pond',   sun:'#ffbf80', sunI:3.5, env:.55, envTint:'#ffe0c4', expo:1.0, table:'#ffe6d0', motes:'pollen', sunPos:[-4.4,5.4,-2.4], fill:1.25 },
  { id:'sakura',  name:'Cherry Garden', sun:'#fff0e4', sunI:3.0, env:.75, envTint:'#fff0f2', expo:1.02, table:'#fff6f2', motes:'petals' },
  { id:'autumn',  name:'Autumn Garden', sun:'#ffd9a0', sunI:3.4, env:.6, envTint:'#fff0dc', expo:1.0, table:'#fff0e0', motes:'leaves' },
  { id:'snow',    name:'Snowy Garden',  sun:'#eaf0ff', sunI:2.5, env:.9, envTint:'#e4ecf8', expo:1.0, table:'#e6eaf0', motes:'snow' },
  { id:'night',   name:'Lantern Night', sun:'#a9bfe8', sunI:1.7, env:.3, envTint:'#9fb4e0', expo:1.05, table:'#c6cde0', motes:'fireflies', night:true },
  { id:'bamboo',  name:'Bamboo Grove',  sun:'#fbf6c8', sunI:3.1, env:.65, envTint:'#eaf4d8', expo:1.0, table:'#f8fbe8', motes:'pollen' },
  { id:'studio',  name:'Quiet Room',    sun:'#fff0dc', sunI:3.2, env:.7, envTint:'#fff8f0', expo:1.0, table:'#fff6ec', motes:'dust' },
];

export const IDEAS = [
  'Make a windswept pine, as if it grew beside the sea.','Try a maple in autumn red, in a sky-blue pot.','Put a sleeping cat under a cherry tree.',
  'Make a little forest, and add stepping stones.','Try a waterfall juniper in a tall pot.','Make a winter tree with bare branches in the snow.',
  'Pick a pot in your favourite colour, then choose a tree to suit it.','Hang lavender wisteria over a small koi pond.','Trim one tree until you can see every branch.',
  'Make a golden ginkgo with leaves scattered on the moss.','Make two trees together, like an old couple.','Try the night garden and add a stone lantern.',
  'Bend one branch very slowly, and see how it feels.','Make a crab apple for the kitchen window.','Make a tree that reminds you of somewhere you have been.',
  'Try an olive in a simple stone bowl.','Make a round elm like the tree in a village square.','Give a tree to someone: take its photo and send it.',
  'Make the smallest tree you can.','Use only one ornament, and find the right spot for it.','Make a slender tree with just a few leaves on top.',
];
