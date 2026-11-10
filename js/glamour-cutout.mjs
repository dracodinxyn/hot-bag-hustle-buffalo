/** Exactly one original adult woman, selected by persisted people.glamourId. Static artwork only. */
import { getCharacter, escapeXml } from './characters.mjs';
export function renderGlamourCutout(S,id,{size=128,name}={}){
 if(id!==S.people?.glamourId)return null;
 let c;try{c=getCharacter(id);}catch{return null;}
 if(!c||c.pronouns!=='she/her')return null;
 const skin=c.look.skin,hair=c.look.hairColor,n=escapeXml(name||c.name.display),uid='glam-'+id,px=Math.max(16,Math.min(512,Number(size)||128));
 const pearls=Array.from({length:15},(_,i)=>`<circle cx="${85+i*5}" cy="${153+Math.sin(i/14*Math.PI)*16}" r="2.6" fill="#fff4d6" stroke="#bba16d" stroke-width=".8"/>`).join('');
 const beads=Array.from({length:70},(_,i)=>`<circle cx="${72+(i*17)%98}" cy="${204+(i*23)%99}" r="${.7+i%3*.3}" fill="${i%2?'#e3d2f3':'#a78dbf'}" opacity=".7"/>`).join('');
 const curls=Array.from({length:12},(_,i)=>`<path d="M${64+i*10} 40q-22 26-12 50t-8 65" fill="none" stroke="${i%2?'#ffffff':'#100e20'}" stroke-opacity=".15" stroke-width="3"/>`).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 240 320" role="img" aria-label="${n}" data-glamour-person="${id}" data-adult-age="28" data-rigid-cutout="true"><title>${n} — adult woman, age 28; one rigid glamour cutout</title><defs><linearGradient id="${uid}-dress" x2="1" y2="1"><stop stop-color="#241b43"/><stop offset=".45" stop-color="#765398"/><stop offset="1" stop-color="#2d214a"/></linearGradient><radialGradient id="${uid}-skin"><stop stop-color="${skin}"/><stop offset="1" stop-color="${skin}" stop-opacity=".8"/></radialGradient><linearGradient id="${uid}-lip" y2="1"><stop stop-color="#c46983"/><stop offset=".55" stop-color="#8b3c64"/><stop offset="1" stop-color="#dfa0ab"/></linearGradient></defs>
 <path d="M54 148Q28 66 60 34Q120-9 176 34Q207 87 182 159L163 188H77Z" fill="${hair}" stroke="#282035" stroke-width="3"/>
 <path d="M91 127L88 160Q121 187 153 158L148 126Z" fill="${skin}" stroke="#8c6376" stroke-width="1.5"/>
 <path d="M88 152Q64 145 52 171L35 250Q39 262 52 252L80 190M153 153Q181 149 191 174L206 248Q198 261 188 250L163 188" fill="${skin}" stroke="#8c6376" stroke-width="1.5"/>
 <path d="M80 168Q120 192 161 168L168 205Q159 222 177 309Q120 326 63 309L79 205Z" fill="url(#${uid}-dress)" stroke="#30243f" stroke-width="2"/>
 <path d="M81 179Q120 205 159 180M88 210Q117 231 160 216M88 241Q120 251 165 241M75 286Q125 303 170 287" fill="none" stroke="#ab87bc" stroke-width="1.5" opacity=".7"/>${beads}
 <path d="M67 65Q68 23 121 23Q174 28 174 73L165 111Q146 143 121 146Q91 142 72 111Z" fill="url(#${uid}-skin)" stroke="#8c6376" stroke-width="1.4"/>
 <path d="M66 76Q49 46 75 28Q117 4 160 26Q191 44 174 83Q147 63 139 42Q108 69 66 76Z" fill="${hair}"/>
 ${curls}<path d="M80 80Q96 68 109 79M133 79Q149 68 163 80" fill="none" stroke="${hair}" stroke-width="3" stroke-linecap="round"/>
 <path d="M78 87Q94 75 111 87Q96 99 78 87M131 87Q148 75 164 87Q148 99 131 87" fill="#f5e9df" stroke="#694a60" stroke-width="1.5"/>
 <ellipse cx="96" cy="87" rx="5" ry="6" fill="#6c7463"/><ellipse cx="147" cy="87" rx="5" ry="6" fill="#6c7463"/><circle cx="96" cy="87" r="2.5"/><circle cx="147" cy="87" r="2.5"/><circle cx="98" cy="85" r="1.3" fill="white"/><circle cx="149" cy="85" r="1.3" fill="white"/>
 <path d="M78 85l-5-5m12 3-3-6m15 5v-6m35 7 2-6m9 5 3-6m10 9 5-4" stroke="#352537" stroke-width="1.4"/>
 <path d="M120 84l-6 23q7 5 15-1" fill="none" stroke="#a07680" stroke-width="1.4"/><ellipse cx="86" cy="109" rx="13" ry="6" fill="#d78d99" opacity=".22"/><ellipse cx="157" cy="109" rx="13" ry="6" fill="#d78d99" opacity=".22"/>
 <path d="M104 122q10-9 17-4q7-5 17 4q-17 16-34 0" fill="url(#${uid}-lip)" stroke="#93526a" stroke-width=".7"/><path d="M107 122q14 2 28 0" stroke="#6d3a55" stroke-width=".8"/><path d="M113 129h15" stroke="#efd0cc" stroke-width="1" opacity=".7"/>
 <path d="M72 108q-13 9-5 25q12 9 15-4" fill="none" stroke="#dac18b" stroke-width="4"/><path d="M169 108q13 9 5 25q-12 9-15-4" fill="none" stroke="#dac18b" stroke-width="4"/><path d="M69 125l-4 10 6 8 6-8Z M172 125l-5 10 6 8 6-8Z" fill="#e8dcf0" stroke="#ac98b6"/>
 ${pearls}<path d="M117 172l5 12 5-12-5-6Z" fill="#ecd9f2" stroke="#b89b69"/>
 <path d="M39 236l13 5m138 0 13-5" stroke="#ead2a2" stroke-width="6"/>
 <path d="M54 42l6-9 7 4 4-10 8 4 7-9 8 7" fill="none" stroke="#e7ca91" stroke-width="3"/><circle cx="78" cy="29" r="4" fill="#f7e1fa"/>
 </svg>`;
}
