# Guide : post LinkedIn d'une release Heliarc (voix de Michaël)

Les règles générales (accroche, structure, voix, hashtags, média, lien, première heure) sont dans le skill `linkedin-post` (`rules.md`), plus récent : il l'emporte en cas d'écart. Ce fichier garde le premier corpus et le gabarit propre à Heliarc.

Source : 28 posts d'annonce ou d'avancement relevés sur 5 recherches LinkedIn FR (posts de moins d'une heure à un an) + les posts passés de Michaël. Prénoms seuls. Chiffres d'engagement notés réactions / commentaires / partages (ordre supposé, un seul chiffre = réactions). Limites : pas de nombre d'abonnés, auteurs en 2e et 3e cercle mélangés, petit échantillon. Lire les médianes comme des tendances, pas des lois.

## 1. Structures qui marchent (classées par engagement observé)

**A. Hook contraste + récit + leçon** (médiane 60 réactions, n=5, posts longs, 1 000 à 3 000 car.)
- L1-2 : contraste ou promesse tenue/ratée en une phrase courte (« J'ai construit X. Sans Y. »).
- Récit en 3 à 6 paragraphes d'1 à 3 phrases : d'où vient le besoin, ce qui a coincé, ce qui a marché.
- Leçon ou « la suite » (promesse datée), éventuellement une question.
- Exemples : Nour 128/18/2 (hook « sans écrire une seule ligne de code », suite promise dans 2 semaines), Benjamin 123/6/9 (hook prix concurrent, puis vrais chiffres : 50k pulls, +300 stars), Bernard 60/16/6 (récit long, lien en 1er commentaire, question finale), Raphaël 16/4 (série « épisode 1/6 »), Pierre-Gilles 11/10.

**B. Bilan honnête : fait / raté / suite** (médiane 35, n=4, 600 à 1 500 car.)
- L1 : décalage entre prévision et réalité. Puis 3 blocs courts avec flèches : ce qui est fait, ce que j'ai mal estimé, ce qui vient.
- Fin : 1 à 2 questions.
- Exemples : Ivica 85/88/5 (blocs « What's done so far / What I got wrong / What's next », 0 hashtag, 0 emoji), Florent 45/6/2 (liste « -> » ancien état vs nouveau), Marin 25/16/2 (flux en 5 étapes), huggo 9/1/1 (« Première étape, Deuxième étape, Troisième étape », offre d'échanger à la fin).

**C. Problème vécu → j'ai construit → ce que ça fait → appel aux retours** (médiane 14, n=5, 450 à 1 200 car.)
- L1 : le résultat ou la friction. L2-3 : pourquoi je l'ai fait. Puis 1 paragraphe ou 3 puces sur ce que ça fait. Puis lien. Puis demande de retours précise.
- Exemples : Mav 33/1/5 (« Le lien : » puis « dites-moi ce qui ne marche pas »), Stephanot 24/3 (besoin → outil → invitation à contribuer, captures annoncées), Mathieu 14/1 (râle drôle sur Elasticsearch, « j'ai jamais fait de RUST », « dites-moi en commentaire »), Steeve 13/1, Tarek 7/1. C'est aussi le format du dbx de Michaël : 19/1/1, 1 171 impressions.

**D. Annonce de version sèche : titre + liste + liens** (médiane 7, n=5, 650 à 1 500 car.)
- « J'ai sorti la version X » + puces de fonctions + liens + « vos retours ».
- Exemples : Thomas 7/3/1 (Cascades 1.0, puces •, deux liens étiquetés), Stephane 8/4 (10 hashtags), Sara 6/5, Lance 13/2/4, Ken 1.
- Constat : c'est la forme naturelle d'un post de release et c'est la moins performante. Ne pas l'utiliser seule : prendre le hook de A ou de B et le contenu de C.

## 2. Codes LinkedIn observés (28 posts)

- **Hook** : coupure « … plus » vers 210 car. Les hooks forts font 40 à 120 car., une phrase, avec tension : contraste (Nour), promesse vs réalité (Ivica : « That was 16 days ago »), prix d'un concurrent (Benjamin), phrase brute sur le besoin (Mathieu). Les hooks de simple annonce (« Mon nouveau projet est disponible », « J'ai lancé X ») sont à 6 à 24 réactions.
- **Longueur** : médiane des 7 posts à 25+ réactions ≈ 1 400 car. (de 867 à 2 944). Release post : viser 700 à 1 200 car., 10 à 16 lignes.
- **Aération** : une ligne vide entre blocs de 1 à 3 phrases. Ivica, Dimitri, Florent mettent presque une phrase par ligne ; Mav, Thomas, huggo écrivent en paragraphes denses. Les deux marchent, jamais de bloc de plus de 5 lignes.
- **Listes** : 13 posts sur 28 en ont. « • » 5 fois, « → » ou « -> » 3 fois (Ivica, Florent, Paulo ; aussi dbx), numérotées 3 fois, emoji-puces 1 fois (Marin), tirets 1 fois. 3 à 5 éléments, une ligne chacun.
- **Emojis** : 11 posts sur 28 n'en ont aucun, dont 3 des 7 posts à 25+ réactions (Mav, Ivica, Bernard ; Benjamin n'a qu'un drapeau). Les autres en mettent 1 à 4, surtout en étiquette de lien (Thomas : 🌐 site, 💻 code). Seuls Marin (11) et Tayler (7) en alignent beaucoup ; Tayler : 2 réactions.
- **Hashtags** : 11 posts sur 28 sans hashtag ; les 17 autres en mettent de 2 à 10, médiane 5, toujours en dernière ligne. Les 7 posts à 25+ réactions : 0, 0, 2, 3, 4 (5 posts) et 7, 8 (2 posts). Pas d'effet visible. Viser 3.
- **Hashtags qui vivent** (relevé du 30/11/2026 : posts publiés dans les dernières 24 h et part en français). Actifs et francophones : #DeveloppementWeb, #ViePrivee, #Cybersecurite, #Productivite, #IntelligenceArtificielle, #IA. Actifs mais anglophones : #OpenSource, #BuildInPublic, #ClaudeCode, #MCP, #JavaScript, #ElectronJS. Morts (0 ou 1 post en 24 h) : #Navigateur, #NavigateurWeb, #WebBrowser, #ArcBrowser, #OutilsNumeriques, à ne pas utiliser. Recette : #OpenSource + 2 francophones qui collent au sujet (vie privée, IA, productivité). Le vrai référencement vient des mots du post lui-même (LinkedIn et Google indexent le texte) : mettre le nom de ce qu'on remplace ou de ce qu'on cherche (« alternative à Arc », « bloqueur de pubs ») dans les deux premières lignes.
- **Liens** : dans le corps pour 11 posts (médiane 8 réactions), en 1er commentaire pour 3 (Pierre-Gilles 11/10, Raphaël 16/4, Bernard 60/16/6, médiane 16). n=3 et Bernard tire la moyenne : non comparable. Défaut : lien dans le corps. Aperçu de lien visible dans le dump pour 4 posts à un seul lien (Mav, Tarek, Stephanot, Mathieu), pas pour les 2 posts à deux liens (Thomas, remix de Michaël).
- **Appel final** : environ 20 posts sur 28 finissent par une demande (retours, essai, contribution, question). Les demandes précises (« dites-moi ce qui ne marche pas », Mav ; « des conseils en UI », huggo) valent mieux que « qu'en pensez-vous ? ». Les commentaires les plus hauts : Ivica 88 (promesse d'accès anticipé + 2 questions), Nour 18, Marin 16, Bernard 16. Mav a 1 commentaire malgré sa demande : une demande seule ne suffit pas.
- **Mentions** : 2 posts sur 28 (Louise, Lance Adrian), pour des co-auteurs. Aucune mention nécessaire pour une release solo.
- **Médias** : non détectables dans les dumps, sauf mentions (« captures ci-dessous », Stephanot 24/3 ; vidéo d'une minute, Lance). 8 posts sur 28 redoublent le texte en anglais sous un séparateur : ne pas le faire sans demande explicite.
- **Nombres** : les posts avec de vrais chiffres vérifiables (Benjamin, Ivica, Raphaël : 207 000 fichiers, 126 tests) se démarquent. Chiffre inventé ou arrondi flatteur : interdit.

## 3. Voix de Michaël sur LinkedIn

Base : son dbx (11 mois) est le seul post à copier : constat « J'ai arrêté de… », « Avant, c'était : » + 5 flèches, « Du coup, j'ai développé… », « Ce que X fait concrètement », commandes réelles, une ligne de flux. Le reste de son ancien contenu (2 ans) est à ne pas reproduire.
- **Tu**, pas vous (dbx : « Si tu as déjà un VPS + Docker »). Pour l'appel aux retours, éviter « vos retours » (il mélange tu et vous dans dbx) : « dis-moi », ou « retours bienvenus ». En Teams il tutoie tout le monde, il n'y a aucune formule de politesse ni signature : pas de « Bonjour à tous », « Cordialement », « N'hésitez pas ».
- **« je »** pour ce qu'il a fait (« j'ai ajouté », « j'ai corrigé »), **« on »** pour ce que l'outil permet à celui qui lit ou pour ce qu'il reste à faire. Pas de passif impersonnel.
- **Raisonnement à voix haute** : constat, puis « du coup » ou « donc », puis conclusion. Marqueurs piochés sans forcer, 2 par post au maximum : « en fait », « du coup », « en gros », « le truc c'est que », « à priori ». Une négation parlée (« c'est pas ») tolérée, jamais de « mdr », « p'tin », capitales, mots déformés : le public n'est pas l'équipe.
- **Un seul « ! »**, sur la phrase de conclusion ou d'action, s'il est sûr de lui.
- **Langage simple et concret** : libellé exact de l'écran (Settings → Privacy), raccourci réel, commande réelle, pas « fonctionnalité innovante ». Expliquer le quoi/pourquoi avant le détail. LinkedIn n'affiche ni backticks ni gras : écrire la commande nue sur sa ligne.
- **Court, une idée par ligne**, comme ses messages Teams. Il s'excuse du « pavé » quand c'est long : sur LinkedIn, couper plutôt que s'excuser.
- **Auto-dérision légère** possible (Michaël rit de lui-même dans ses messages, Mathieu fait pareil avec Rust), une fois, sans en faire un procédé. Un émoji au plus, 😂 exclu.
- **À abandonner de ses anciens posts** : murs d'emojis (🚀🌐✨ en série), 6 à 9 hashtags (npm tuto : 9, dbx : 7), « Je suis ravi de partager », « passionné », « merveilleuse », « véritable révélation », « bluffé », « Préparez-vous à… », « Faites tourner un maximum », l'appel final à 3 options numérotées de dbx (1 commentaire), « primitives » et autres noms abstraits.

## 4. Interdits

- Tiret cadratin et demi-cadratin comme séparateur, ni dans le texte ni dans les titres : virgule, deux-points avant une liste, ou deux phrases. Pas non plus de « - » utilisé comme tiret de remplacement. Relire exprès.
- Mots de hype : révolutionnaire, game-changer, seamless, incroyable, incontournable, boostez, décuple, next level, « ultra », « hyper » en intensif, « je suis ravi/fier de », « passionné », « aventure », « nouvelle étape », « excité d'annoncer ».
- Chiffres inventés ou non vérifiés (téléchargements, étoiles, gain de temps, « 10x »). Pas de chiffre vaut mieux qu'un faux : donner une commande ou un libellé d'écran à la place. Tout fait vient du `git log`, du code ou de la fiche de release.
- Appâts : « like si », « commente X pour recevoir », « tag un ami », « partage pour aider », « abonne-toi ».
- Plus de 3 emojis, plus de 5 hashtags (3 visés).
- Tics IA (unslop) : phrases de bilan creuses (« l'avenir s'annonce prometteur »), « pas seulement X mais Y », séries de trois forcées, synonymes en rotation, « fluide », « robuste », « puissant », adverbes d'appui (« vraiment », « réellement »), deux-points au milieu d'une phrase, titres en Title Case, gras, apostrophes et guillemets courbes (rester en caractères droits), « Dans un monde où… », « Plongeons… », « Spoiler », « Et si je vous disais », « Ce n'est pas X, c'est Y », questions génériques (« Et vous, qu'en pensez-vous ? »).
- Anglais hors termes d'usage (release, open source, bug), pas de version anglaise sauf demande.
- Rien de privé : pas d'email, de numéro, de nom de collègue ou de client.

## 5. Gabarit Heliarc (release)

Principe : hook de A ou B, contenu de C, une ligne d'honnêteté de B. Total 700 à 1 200 car. Remplir uniquement avec des faits du changelog et du code.

```
[HOOK, 1 phrase de 40 à 120 car. : friction vécue OU résultat concret OU décalage prévu/réel]
[Suite du hook, 1 phrase : le pourquoi, en langage simple]

Heliarc est un navigateur de bureau open source que je développe. La [x.y.z] est sortie.

Le truc c'est que [constat de départ : ce qui énervait, avec un cas réel]. Du coup [ce qui a été fait, 1 phrase].

Ce qui change :
→ [libellé exact ou raccourci] : [effet concret en 1 ligne]
→ [idem]
→ [idem, 3 puces, 4 maximum]

Exemple : [scénario réel de 1 à 2 phrases, avec la commande ou le chemin dans les réglages]

Ce qui reste bancal : [1 limite honnête, ou ce qui n'est pas géré].

[Question précise, 1 ligne : ce que tu veux savoir de ceux qui l'essaient]

Article : https://heliarc.weirdscience.dev/blog/[slug]/
Release et téléchargement : https://github.com/mikedotJS/heliarc/releases/tag/v[x.y.z]

#OpenSource [+ 2 tags de la liste « Hashtags qui vivent »]
```

Règles d'usage : liens dans le corps (défaut), article d'abord, release ensuite, chacun sur sa ligne avec un mot d'étiquette ; 0 à 2 emojis (📝 article, 💻 release, comme les étiquettes de Thomas) ; le hook ne dit pas « nouvelle version » : il dit ce qui change pour la personne. Si aucun fait concret ne supporte la ligne « Ce qui reste bancal », la supprimer plutôt que l'inventer. Montrer le post à Michaël avant publication.

## 6. Deux hooks du corpus (paraphrasés) et leur transposition

- **Raphaël** (33/1/5) : une phrase qui donne le résultat et un détail inattendu sur le lieu d'exécution de son assistant IA, sans adjectif. Forme à adapter : « [Ce que j'ai fait], et [détail concret et surprenant]. » Ex. : « J'ai ajouté le blocage de sites à horaires dans mon navigateur, et la pause de 5 minutes se fait depuis l'écran bloqué. »
- **Mathieu** (14/1) : il commence par râler sur un irritant précis du quotidien de dev, avec humour, puis avoue son manque d'expérience (« j'ai jamais fait de RUST »). Forme à adapter : « [Outil que tout le monde utilise] c'est bien, sauf quand [situation précise que je vis]. » Utile quand la release corrige une friction personnelle de Michaël.
