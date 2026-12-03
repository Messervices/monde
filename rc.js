/* JE RÉVISE MES COURS : ouvre entrainement-sante-publique.html dans l'application.
   Pour modifier le contenu, remplacer le fichier entrainement-sante-publique.html (même nom). */
(function(){
const home=document.getElementById('home'),sec=document.getElementById('rc'),fr=document.getElementById('rcFrame');
document.getElementById('goRc').onclick=()=>{home.hidden=true;sec.hidden=false;
  if(!fr.getAttribute('src'))fr.src='entrainement-sante-publique.html';scrollTo(0,0)};
document.getElementById('rcBack').onclick=()=>{sec.hidden=true;home.hidden=false;scrollTo(0,0)};
})();
