# Brown-bear hunt behavior used in Bear Rush

> **Evidence versus game tuning:** the sources below support ecological direction and limitations. The per-animal seconds, pursuit radii and capture windows are **game-balance settings**, not measurements of real-world chase durations.

## General brown-bear hunt loop

Brown bears are opportunistic omnivores, not pursuit specialists. A review of ungulate predation reports substantially more kills of newborn and yearling animals than adults. It describes scent-led searching, occasional chases, and bears as relatively poorly adapted to prolonged cursorial pursuit; field accounts include hunts much longer than a practical game encounter. [1] [2]

For the takedown, source accounts describe bites to the head/neck or back of the neck, and forepaw strikes that can injure the spine; bears then feed at the carcass rather than collecting prey through incidental contact. [1] [3]

In the game, follow a track and close the gap until the marker turns green. Press Hunt once. The bear turns toward the marked animal, drives forward, sweeps a forepaw and closes its jaw. The animal reacts briefly on contact. Walking through a healthy or tired animal awards no points. These compressed encounters are tuned for playability.

## Evidence and design choices by target

### Deer and fawn

Brown bears are opportunistic omnivores. In eastern Hokkaido, scat analysis across 1999–2008 found deer-fawn hair occurrence increased during a local deer-population irruption; samples were deliberately taken during the deer birthing season (late May–late July). This supports fawns as a more plausible bear-hunt target than treating adult deer as routine prey, but scat data do **not** measure chase style or capture time. [4]

A northeastern Minnesota white-tailed deer study documented summer fawn predation by wolves and **black bears**, not grizzlies. A Virginia camera-collar study likewise found black-bear deer meals were predominantly scavenged; its observed bear hunting events were on fawns. These studies support age/season caveats but are not direct grizzly behavior results. [5] [6]

**Game treatment:** deer and fawn have separate alertness, flight speed, pursuit endurance and pounce distance. Fawns use the shorter, more vulnerable chase. Adult-deer encounters remain a game abstraction; the hunts are not represented as the typical way a grizzly obtains deer meat.

### Moose

A North American review identifies grizzly/brown bears as important predators of neonatal moose calves, with vulnerability concentrated in the first days/weeks after birth. In one east-central Alaska calf study, 84% of observed mortality occurred within 21 days of birth. Across collared-bear studies, reported minimum kill rates differ greatly between calves and adults. Adult kills do occur, including cows during/after parturition, but are not a reasonable ordinary baseline. More recent Minnesota work concerns **black bears** and also describes a short period of heightened calf vulnerability. [2] [7]

**Game treatment:** moose are the longest, most demanding ungulate chase, with lower turning response. Treat the target as an exceptional encounter. The procedural antlered actor is not an age-specific biological model; it should not be read as evidence that adult moose are routine grizzly prey.

### Rabbit / snowshoe hare

The National Park Service describes snowshoe hares as active year-round, seasonally camouflaged, well-adapted to escape, and prone to freeze when they detect a predator. In a peer-reviewed experiment, hares fleeing a leashed dog moved faster and on straighter paths than foraging hares. The authors discuss tighter turns at very close predator distances as a plausible escape response, but their dog trial was a startle rather than a prolonged natural chase. That distinction matters: constant zig-zagging at every distance would overstate the evidence. [8] [9]

**Game treatment:** the hare pauses briefly at detection, then makes a quick, relatively straight burst at range; evasive steering strengthens only as the bear closes. The close-turn phase is a gameplay interpretation, not a claim that the cited study measured it during a bear pursuit.

### Coyote

Coyotes are not a conventional bear-prey species. Recent grizzly-recovery modeling identifies interference competition with coyotes and other large carnivores as a meaningful interaction and discusses intraguild killing; that paper models ecosystem effects rather than measuring a routine grizzly–coyote hunt rate. Separate western-U.S. carnivore field research found coyotes readily scavenged cougar kills while navigating predation risk from cougars; it is **not** evidence that bears commonly hunt coyotes. [10] [11]

**Game treatment:** honor the requested coyote encounter as an exceptional competitor challenge, not a routine diet item. Coyotes have longer alerting distance, high escape speed, a wide pursuit/escape envelope and the longest stamina requirement. The chase/capture scenario itself is an explicit game abstraction.

### Salmon and the river

At Mikfik Creek, Alaska, researchers watched 49 brown-bear fishing events; 38 had usable capture times. Bears waited for and pursued sockeye in shallow riffles and also chased, dived and waded in pools. Mean time spent fishing to capture a small adult fish was about **3 minutes** at that site, with high variability; it is not a universal time. A separate McNeil River study tracked 105 chum salmon and documented heavy predation below a seasonal migration barrier. Katmai National Park explains that fishing success depends on concentrated runs and site/run timing: a temporary barrier can make salmon catchable, while dispersed fish in broad water are harder to catch. [12] [13] [14]

Salmon swim upstream and dart downstream when startled. A quiet approach lets you get closer. Press Hunt from the bank or while wading to scoop the marked fish and lift it above the water. The game compresses a fishing encounter into a single action and keeps fish available throughout a run.

### Drifting wood

Moving logs are the requested river-only hazard. Their movement follows the modeled downstream direction; collision sweeps between frames so the bear cannot pass through a log at speed. The minimap shows nearby logs. Wood collision is a **game hazard design**, not a sourced claim about a standard bear injury rate.

## Encounter balance in game time

The bear can attack fresh or tired animals at any speed. The green marker selects one animal within **5.8 m** on land or **4.2 m** for salmon. Nearby animals take priority, with a preference for those in the camera's direction. A clear path is required. The lock stays on that animal through the strike.

The attack checks the relative motion of both animals between simulation steps. A land strike can connect from 0.26 to 0.65 seconds after launch. A fishing strike can connect from 0.235 to 0.56 seconds. The cooldown is 0.86 seconds from launch. Each successful attack awards one catch.

Sustained close pursuit drains prey stamina. At 20% the animal slows, giving players extra time to get within range. The amber bar tracks this fatigue.

| Animal | Continuous chase until tired | Time at reduced speed |
| --- | ---: | ---: |
| Rabbit | 3.36 s | 2.7 s |
| Fawn | 4.16 s | 4.4 s |
| Deer | 6.72 s | 4.0 s |
| Elk | 8.16 s | 3.6 s |
| Moose | 9.76 s | 3.7 s |
| Coyote | 10.56 s | 3.0 s |

Five drifting logs move at **1.8–2.8 m/s** and cost **22% health** on contact in the water. Wading slows the bear and disables sprinting. On land, watch for poisonous food, bear traps and trenches.

## References

[1]: https://link.springer.com/article/10.1007/s13364-018-0396-7 "A meta-analysis of ungulate predation and prey selection by brown bears"
[2]: https://www.adfg.alaska.gov/static/home/library/pdfs/wildlife/research_pdfs/alces/760.pdf "Bear predation on moose: a review of recent North American studies and their management implications"
[3]: https://www.largecarnivores.fi/species/brown-bear/bears-diet-and-hunting-behaviour.html "Bear's diet and hunting behaviour"
[4]: https://doi.org/10.1007/s11284-012-0962-4 "Increased brown bear predation on sika deer fawns following a deer population irruption in eastern Hokkaido, Japan"
[5]: https://www.usgs.gov/publications/wolf-and-bear-predation-white-tailed-deer-fawns-northeastern-minnesota "Wolf and bear predation on white-tailed deer fawns in northeastern Minnesota"
[6]: https://dwr.virginia.gov/blog/the-virginia-appalachian-carnivore-study-black-bears-white-tailed-deer-in-the-appalachian-mountains-of-virginia/ "Virginia Appalachian Carnivore Study: Black Bears & White-tailed Deer"
[7]: https://doi.org/10.1002/jwmg.22618 "Spring black bear harvest and predation pressure on moose calves"
[8]: https://www.nps.gov/articles/snowshoe-hare.htm "Snowshoe Hare"
[9]: https://www.umt.edu/mills-lab/files/2015/10/contentserver.pdf "Avoiding and escaping predators: movement tortuosity of snowshoe hares in risky habitats"
[10]: https://research.fs.usda.gov/download/treesearch/80640.pdf "Predicting community interactions under grizzly bear rewilding and considerations for coexisting large carnivores"
[11]: https://pmc.ncbi.nlm.nih.gov/articles/PMC8536332/ "Variable strategies to solve risk–reward tradeoffs in carnivore communities"
[12]: https://scholarsarchive.byu.edu/cgi/viewcontent.cgi?article=2695&context=wnan "Time required for brown bears to capture and consume Pacific salmon"
[13]: https://doi.org/10.2192/URSUS-D-12-00006.1 "Interactions between brown bears and chum salmon at McNeil River, Alaska"
[14]: https://www.nps.gov/katm/learn/photosmultimedia/brown-bear-frequently-asked-questions.htm "Brown Bear Frequently Asked Questions"
