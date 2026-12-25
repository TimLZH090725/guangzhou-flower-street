# Walking study · 15 December 2026

The street has 493 articulated performances. 188 walk along authored routes. The gait pass leaves the other 305 roles alone. Two seated performances were subsequently reworked for shot 05. The separate walking study shows the same actor and action three times. Actor 332 carries a New Year citrus pot under the arch. All three copies share the action in the Blender file. The 60 Hz study runs from frame 1950 through 2309. The colour stage uses simplified Workbench viewport materials.

## Iterations

1. The original walkers used a weight shift and two-bone legs. Their stance targets rotated with each local heading. A change in which leg limited the root height could produce a sharp drop. Some decimated shoes had raised heels at their authored neutral angle.
2. We located each footprint on the world trajectory, solved the supporting tangent of each actual shoe separately, integrated the sole's rolling radius and softened the exchange of weight between feet. The new curve includes controlled acceleration, gradual heel lift, toe clearance, counter-rotation, independent head turns and cadence variation. The wrist and prop pass recomputed arm reach for family pairs, shoppers with bags and customers carrying citrus or orchids. The first presentation used this pass for its new street takes.
3. We compared the angular profiles with the slow and normal level-walking groups in [Shank motion analysis for quantifying knee gait deviations, table 1](https://www.thekneejournal.com/article/S0968-0160%2825%2900315-1/pdf#page=5). The first pass bent the knee too far on landing. We adjusted the timing of heel rise and weight transfer for each stride relative to stature. The work uses original curves and no captured motion data. The final pass reduced knee acceleration and residual slide. Head and pelvis acceleration rose slightly against the first presentation while remaining well below the original.
4. Inspection from behind showed a dark, intermittent pattern on the back of a peach jacket. A moving plait passed through the coat. We refitted 19 walkers and added a delayed sweep to the loose ends. We tested actors 351 and 401 in 70 and 34 sampled poses. The median intersecting hair and coat polygon pair counts fell from 555 and 956.5 to zero. No intersection was detected in those 104 revised poses.

## Evaluation at 60 Hz

| Measured quantity | Original | Presentation pass | Final motion |
|---|---:|---:|---:|
| Near-ground horizontal speed, P95, mm/s | 135.24 | 7.55 | 3.48 |
| Deepest shoe below the ground plane, mm | 6.87 | 0.48 | 0.57 |
| Largest gap under the lower shoe, mm | 0.54 | 1.15 | 1.21 |
| Pelvis acceleration, P95, m/s² | 21.48 | 2.39 | 2.63 |
| Head acceleration, P95, m/s² | 21.45 | 2.37 | 2.58 |
| Knee acceleration, P95, m/s² | 40.55 | 18.21 | 14.46 |
| Largest range in a carrier's wrist-to-pot radius, mm | 1.06 | 0.52 | 0.44 |
| Largest range in a family pair's wrist spacing, mm | 3.68 | 0.50 | 0.59 |

The comparison uses 17 walkers and 485 consecutive intervals per person across three windows, for 8,245 person-intervals per pass. Starting times on the original 24 fps action timeline are 65.2, 789.2 and 1293.2, with 90, 245 and 150 intervals respectively. Samples are 0.4 action frames apart. IDs are 023, 058, 153–156, 332, 346, 366, 397, 399, 402, 403, 407, 426, 429 and 431.

Blender evaluates the garment and shoe geometry, including armature deformation and any subdivision. For each foot, the test tracks one material point with the lowest mean height across each consecutive pair. It counts horizontal speed only when both endpoints are less than 3 mm above the shared plane. Changing which vertex supports a rolling sole does not by itself produce slide in this metric. Accelerations use world-space second differences within each window. P95 is the 95th percentile.

These measurements describe sampled 3D poses. They do not measure the motion-converted video or guarantee clearance at every paver, sleeve, finger or prop. Tracking wrist spacing tests grip stability and does not prove fingertip contact.

## Full timeline check

A separate pass evaluated Blender animation curves and propagated the recorded joint transforms through the rig at all 3,600 output times for all 188 walkers. The 676,800 poses in each version cover frames 3 through 3602 of the 60 fps scene. All positions and rotations were finite. The previous root curves held after action frame 1440. The new endpoint tangents continue through the last 60 Hz samples. The slowest measured ground speed stayed above 0.63 m/s and no sampled main limb or torso joint rotated more than 6.69° per frame.

This faster check uses rigid soles derived from the support points on the original shoes. It excludes garment skinning and subdivision. All 188 walkers improved on the shoe proxy. The median across walkers of each person's 95th-percentile near-ground speed decreased from 138.49 to 3.38 mm/s. The highest value for any one walker in the new pass was 5.39 mm/s. The directly deformed shoe samples in the table above remain the main contact measurements.
