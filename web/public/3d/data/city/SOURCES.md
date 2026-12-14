# City data (gis.karvina.cz)

Files here come from the public map portal of Statutární město Karviná (https://gis.karvina.cz), read by `web/app/3d/gis-city.mjs`
on 2026-12-14:

| File | Layer | Used for |
| --- | --- | --- |
| containers.json | pakom-pg-objekty-s ("Kontejnerová stání") | where the waste containers stand and how many of which kind |
| parking.json | pakom-pg-park-s ("Parkoviště") | parking places the model did not have |
| lamps.json | paosv osv-sto-i (public lighting poles) | where the street lamps stand, how tall they are |
| signs.json | pakom pk-dzs-z-i (traffic signs) and pk-dzs-s-i (their posts) | every sign on its post, which way it faces, its wording |

**Source and attribution.** Data: mapový portál Statutárního města Karviná (https://gis.karvina.cz). The portal states no licence for
these layers; permission to reuse them can be requested from the city (the portal has a "Žádost o výdej dat" form). They are kept apart
from the OpenStreetMap-derived data of the project (ODbL), whose attribution rules differ.
