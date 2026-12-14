# DroneMap France

Carte interactive simplifiée des restrictions de vol pour drones (catégorie Ouverte) en France, connectée **en direct** aux données officielles de l'IGN et de la DGAC (`data.geopf.fr`).

## Fonctionnalités
- **Données officielles en temps réel** : couche `TRANSPORTS.DRONES.RESTRICTIONS` (WMTS & WFS) — identique à `cartes.gouv.fr`.
- **3 fonds de carte** : Plan simple (par défaut), Plan IGN v2 et Satellite IGN (BD ORTHO).
- **Localisation automatique** au démarrage + recherche de ville / adresse / code postal.
- **Analyse en 1 clic** n'importe où sur la carte : plafond autorisé (120 m, 100 m, 60 m, 50 m, 30 m ou interdit) et remarques officielles DGAC.
- **Recherche intelligente de spots autour de soi** avec analyse du terrain IGN (`BD TOPO` + `RPG` : prairies/champs, accès route propre sans boue, calme) et filtres :
  - **Objectif** : *Fiable*, *Proche*, *Fun*, *Plus haut*
  - **Hauteur souhaitée** : *30 m+*, *50 m+*, *60 m+*, *100 m+*, *120 m*
- **Raccourcis directs SIA** (NOTAM Sofia-Briefing avec copie auto des coordonnées aéronautiques, SUP AIP, AZBA, et lien exact `cartes.gouv.fr`).
- **Compatible PC & Mobile** (panneau masquable, installable sur l'écran d'accueil).

## Avertissement réglementaire
Cette application affiche les restrictions **permanentes** (IGN / DGAC). Avant tout vol, vérifiez les restrictions **temporaires** (NOTAM, SUP AIP, AZBA) sur [sia.aviation-civile.gouv.fr](https://www.sia.aviation-civile.gouv.fr/).
