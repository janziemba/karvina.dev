# City data (gis.karvina.cz)

Files here come from the public map portal of Statutární město Karviná (https://gis.karvina.cz), read by `web/app/3d/gis-city.mjs`
on 2026-12-14:

| File | Layer | Used for |
| --- | --- | --- |
| containers.json | pakom-pg-objekty-s ("Kontejnerová stání") | where the waste containers stand and how many of which kind |
| parking.json | pakom-pg-park-s ("Parkoviště") | parking places the model did not have |
| lamps.json | paosv osv-sto-i (public lighting poles) | where the street lamps stand, how tall they are |

**Terms of reuse are not settled.** The portal states no licence for these layers. Until the city has confirmed in writing that they
may be reused (the portal has a "Žádost o výdej dat" form), these files must not be published. They are deliberately kept apart from the
OpenStreetMap-derived data of the project (ODbL), whose attribution rules differ. Source line for the page: "Data: Statutární město Karviná".
