# Carnet Patte, app de test

Carnet de santé pour animaux (vaccins par valence, soins, véto, dépenses), version de test installable.

- Les données de chaque testeur restent dans son navigateur (localStorage), rien n'est envoyé à un serveur.
- « Autour de moi » : position du navigateur + lieux OpenStreetMap (API Overpass), fond de carte OSM via Leaflet.
- Rappels : notifications locales 30 jours avant, 7 jours avant, le jour J et 7 jours après ; vérifiées à l'ouverture et, sur Android avec l'app installée, en arrière-plan (`sw.js`).

Couleurs : combinaisons de Sanzo Wada, *A Dictionary of Color Combinations* (1-203 par défaut, 2-125 en option).

## Rappels envoyés même app fermée

`envoi/rappels.gs` est un script Google Apps Script. Il garde, dans une feuille Google, l'adresse d'envoi de chaque téléphone abonné et ses dates de rappel (aucun nom ni animal). Chaque jour vers 10 h (Paris), il envoie une notification vide aux téléphones qui ont une date à J-30, J-7, J ou J+7 ; le service worker écrit le texte avec les données du téléphone. Les clés VAPID sont créées par le script lui-même (`installer()`) et restent dans ses propriétés : rien de secret dans ce dépôt.

Pour le brancher : déployer le script en application Web, puis mettre son URL `/exec` dans `RAPPELS_URL` (index.html).
