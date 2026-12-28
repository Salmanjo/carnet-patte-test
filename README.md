# Carnet Patte, app de test

Carnet de santé pour animaux (vaccins par valence, soins, véto, dépenses), version de test installable.

- Les données de chaque testeur restent dans son navigateur (localStorage), rien n'est envoyé à un serveur.
- « Autour de moi » : position du navigateur + lieux OpenStreetMap (API Overpass), fond de carte OSM via Leaflet.
- Rappels : notifications locales 30 jours avant, 7 jours avant, le jour J et 7 jours après ; vérifiées à l'ouverture et, sur Android avec l'app installée, en arrière-plan (`sw.js`).

Couleurs : combinaisons de Sanzo Wada, *A Dictionary of Color Combinations* (1-203 par défaut, 2-125 en option).
