# Notes

## Paper in one line
Planning: goal → actions. Inverse planning (Bayesian ToM): actions → goal. Inverse inverse planning: choose actions so that an observer's inverse planner reaches a target belief, over time.

## Core ideas
- Acting *in* a situation vs. acting *out* a situation. A storyteller optimizes the audience's belief, not the character's reward.
- Inspired by Kukkonen (2014): a story is a "probability design", meaning a journey through the reader's changing beliefs.
- Audience model: Ullman et al. (2009) inverse planner. Grid world, robot + "cheese" agent, MDP, softmax-rational policies, two levels of recursion.
- Hypothesis H = ⟨G_cheese, G_robot, ρ_robot⟩. Posterior P(H | s → a) ∝ P(s → a | H) P(H).
- Script σ = initial state + sequence of transitions. Objective example: f_help(σ) = Σ_t P(ρ_robot > 0 | σ_1:t). Optimized with beam search: 500 random settings, beam width 1, width 100 for flashbacks (SIGGRAPH version, section 3).

## Results
- Exp. 1 (N = 98, 120 animations): "helping" recognized 73% vs. 6% (naïve planning). "Hindering" 63% vs. 29%. "Indifferent" equal (73% vs. 75%).
- Clips differ a lot (counted from Fig. 3). Helping baseline: 18 of 20 clips at 0%. Helping optimized: 3 of 20 at 0%. Hindering optimized: 5 of 20 below 25%.
- Physics mime: differentiable simulator, SHAC actor-critic. Exp. 2 (N = 35): mime judged heavier than real light box 95.7%, heavier than real heavy box 68.6%.
- Storytelling elements as objectives: plot twist, irony, flashback, narrative arc (Vonnegut shapes) with deus ex machina, stumbling.

## Limits (from the paper)
- Scales poorly: state, hypothesis and script spaces grow fast.
- Too slow for real-time improvisation.
- Future work: emotion in the audience model.

## Borges link
Page numbers refer to `papers/Borges1941_The_Garden_of_Forking_Paths.pdf`.

### Plot in brief
Yu Tsun, a German spy in England, knows the name of the town with the new British artillery park. Madden is about to catch him. Yu Tsun cannot send a message to Berlin. He finds the name "Stephen Albert" in the phone book, travels to Albert's house, and talks with Albert about Ts'ui Pen's labyrinth-novel. Then he shoots Albert. The newspapers report the murder. The Chief in Berlin reads the report, understands the message, and the town of Albert is bombed (p. 8).

### Main point: the murder is inverse inverse planning inside the story
- Yu Tsun does not act *in* the situation. He acts *out* a message for one observer, the Chief. This is the paper's "acting in vs. acting out" distinction in its strongest form.
- Mapping:
  - Storyteller = Yu Tsun.
  - Audience = the Chief, who sees only newspaper reports (the observation channel, p. 1–2).
  - Target belief = "the target is the town called Albert".
  - Script σ = take the train, find the man, kill him, get arrested.
- The action is very bad in the world (he kills a friend and is sentenced to hang). Yu Tsun believes that it is his only remaining way to create the belief. This is the paper's claim that a storyteller "might choose a sub-optimal action" for a stronger effect on the audience.
- The Chief "already solved" the puzzle (p. 8). That is a successful inverse planner: P(target = Albert | the reported murder) is high.
- It is also the miming result in an extreme form: the act depicts something (a place name) that it is not.

### Second level: Borges as inverse inverse planner of the reader
The reader's belief about Yu Tsun's goal changes over the story. Each step maps to one storytelling device in the paper.

| Story step | Reader's belief about Yu Tsun's goal | Device in paper |
|---|---|---|
| Frame: the Liddell Hart offensive is delayed, "unsuspected light" (p. 1) | The deposition explains a historical event | Flashback: c(σ) recontextualizes a known fact |
| Phone book, "the one person capable of passing on the information" (p. 2) | Albert is an informant or contact | Ambiguous goal, posterior spread |
| Long talk on the labyrinth (p. 5–7) | Yu Tsun waits for Madden, or the visit is about family history | Belief drifts away from the true goal |
| Yu Tsun says he is Albert's friend, then shoots (p. 8) | Helper, then sudden "hinderer" | Plot twist, close to f_twist: ρ > 0 for t ≤ T/2, ρ < 0 after |
| Last paragraph: the town is called Albert (p. 8) | The whole visit was a message | Flashback-style reinterpretation of all earlier actions |

- Dramatic irony: Albert says that in some futures he is Yu Tsun's enemy (p. 8). The reader then knows more than Albert. This matches f_irony: the audience is certain about something that a character does not know.
- Narrative arc: terror → hope after he escapes on the train (p. 2–3) → calm in the garden → murder → triumph and remorse. Compare with f_arc (rise-fall-rise).

### Third level: the garden itself as the space of scripts
- Ts'ui Pen's novel takes *all* branches at each choice point (p. 6). The paper's optimizer searches the same tree of scripts and keeps *one*. Storytelling = choose a path through the garden for its effect on beliefs.
- The two battle chapters (p. 6–7) reach the same outcome (victory) by different paths. Compare: f_help does not fix the goals or the start state. Many scripts satisfy the same belief objective.
- The chess riddle (p. 7): the book is about time but never uses the word. This is "show, don't tell" as a design rule. The audience infers the concept from what is shown. Yu Tsun's message works the same way: he never says the word "Albert" to the Chief.
- Editor's footnote (p. 1) contradicts the narrator. The reader must model an unreliable narrator. The paper's audience model assumes that all observations are true.

### Critique points from this text
- **Shared hypothesis space.** The message works only because the Chief's hypothesis space contains "a killing can encode a place name". The paper uses a small, fixed space H = ⟨G_cheese, G_robot, ρ⟩. How can a storyteller rely on hypotheses that the audience builds only when it sees the act?
- **One-shot, noisy channel.** Yu Tsun has one action, seen only through newspapers. The paper's audience sees the full trajectory with no noise.
- **Emotion.** Yu Tsun's "infinite penitence" (p. 8) is outside any belief objective. The paper names emotion as future work.
- **Ethics.** Inverse inverse planning is also deception: a "helpful" act is in fact hostile. Compare the paper's references on legibility vs. deceptive motion (Dragan; Pattanayak).

### Discussion questions (draft)
1. Write an objective f(σ) for Yu Tsun. Which term makes the murder better than any other action?
2. Is the Chief a Bayesian inverse planner? What prior does he need?
3. Can a branching story like Ts'ui Pen's novel be optimized at all, or is it the absence of a choice of σ?
4. Plot twists need a wrong belief first. Is a good twist a script that *maximizes* the KL-divergence at one time step?

## Talk outline
Target: 40 minutes of talk, 20 minutes for each speaker. The discussion comes after that. The seminar page does not state the talk length, and the slot is 90 minutes.

The deck has 42 slides in the talk and 20 slides in the appendix. The part dividers count, so the PowerPoint file and the PDF use the same numbers.

Every part answers one question. The roadmap slide lists the questions, each divider repeats it, and the conclusion slide answers them.

Speaker 1 = opening and parts 1-3. Speaker 2 = parts 4-6. The times below come from the speaker notes. They are estimates. Nobody rehearsed them yet.

"Clock" is the time of the speaker at the end of the part. Each divider counts as 15 seconds.

| Part | Slides | Minutes | Clock |
|---|---|---|---|
| **Speaker 1** | | | |
| 0. Opening: vote on the blocking robot, two goals, changing beliefs, roadmap | 1-5 | 4 | 4:00 |
| 1. Three kinds of planning | 6-8 | 3.75 | 7:45 |
| 2. The viewer: kitchen, 30 explanations, update | 9-12 | 4.25 | 12:00 |
| 3. The storyteller: script, score, scenes 1 to 3 | 13-21 | 7.25 | 19:15 |
| **Speaker 2** | | | |
| 4. The evidence: experiment 1, mime | 22-27 | 5.5 | 5:30 |
| 5. Story devices and Borges: twist, flashback, the story, the mapping | 28-37 | 9.75 | 15:15 |
| 6. Assessment: shown and open, timing of recognition, conclusion | 38-41 | 4 | 19:15 |
| Discussion | 42 | open | |

The sum is 38.5 minutes. The rest is a reserve for questions from the room.

### If you run late
- Speaker 1: skip 3 (45 s) and 17 (1 min). If the clock shows more than 9:00 after slide 8, also skip 12 (75 s).
- Speaker 2: skip 37 (75 s), then 30 (45 s).
- Never cut 2, 20, 21, 24, 36 and 40: the vote, the third scene, its answer, the main result, the Borges link and the main criticism.

### Backup slides from the longer version
These slides moved to the appendix. Use them if a question asks for them.

| Slide | Topic |
|---|---|
| 43 | the three kinds of planning side by side |
| 44 | Do the two inverses cancel out? |
| 45 | Rational Speech Acts |
| 46 | nested predictions of robot and cheese |
| 47 | beam search |
| 48 | baseline and optimized method side by side |
| 49 | role of the setting, and the test that we would add |
| 50-51 | dramatic irony, with clip |

The tree of forking paths moved from the appendix to slide 34. It explains the title of the Borges story and shows what the search does. The chess riddle is no longer on a slide: Albert says that the novel is about time but never uses the word. In the same way, Yu Tsun never sends the word "Albert".

### Clips
Present from `slides/main.pptx`. The videos are inside that file. The clips have no sound.

Each slide has speaker notes. Presenter View shows them on the second screen (Alt+F5 opens it on one screen for practice). The first line gives the speaker, the time and the clock at the end of the slide. Text in [brackets] is an action, and the other text is what you say. The source is `\note{...}` in `slides/main.tex`.

Each important clip has its own slide. The next slide explains it.

| Slide | Clip | Length |
|---|---|---|
| 2 | opening scene | 9 s |
| 16 | scene 1: helping, baseline | 7 s |
| 18 | scene 2: helping, optimized | 10 s |
| 20 | scene 3: hindering, optimized | 8 s |
| 25 | mime alone | 16 s |
| 26 | mime next to the two honest robots | 40 s |
| 29 | scene 4: plot twist | 10 s |
| 31 | scene 5: two flashbacks | 6 s each |
| 50 | appendix: irony | 17 s |
| 56 | appendix: narrative arc and stumble | 16 s and 17 s |

- One click of the clicker starts the clip. On slides 31 and 56, the second click starts the second clip.
- The next click goes on, also while the clip plays. Wait for the end of the clip.
- To pause a clip or to play it again, click on the video with the mouse.

The PDF is the backup. There, a click on the still or on "Play clip" opens the file in `slides/video/`.

### Likely questions
- **Why is hindering ahead at first on slide 17?** The paper does not explain it. Our guess: before the robot reaches green, its walk still fits a hindering robot.
- **Why does the time axis go to 30 or 60 if T = 15?** The released code plots one point per character move, so two per turn. The number of turns differs between figures. The paper does not explain it.
- **Which parameters did they use?** β = 2, discount 0.99, move cost 1, stay cost 0.1, goal reward 1. From the SIGGRAPH version and the code.
- **Why does the code have more than 30 hypotheses?** The SIGGRAPH version adds hypotheses for characters that act at random. Its score also rewards scripts in which both characters look rational (section 3.2). The CogSci paper leaves this out.
- **Does the storyteller cheat with lucky outcomes?** Partly. It chooses the outcomes, but an extra term keeps the success rate of the cheese near 60%.
- **Is the binomial test valid?** Each person rated 15 clips, so the answers are not independent. The paper does not report a model with random effects.
- **What does N = 70 mean in Fig. 4b?** 35 people times 12 pairs = 420 answers, and 420 / 6 bars = 70. This is our calculation.
- **Is this not simply manipulation?** The same method works for both. The paper cites work on legible and on deceptive motion.
- **What is the difference from Rational Speech Acts?** A speaker aims at one inference. A storyteller aims at a path of beliefs over time.

### Toy grid numbers (part 1)
8x5 grid, start (0,2), green (7,3), pink (7,1). Step cost 1, softmax beta = 1, uniform prior over the two goals. Our own calculation, not from the paper.
- Late turn (six right, up, right): belief in green stays at 50% through step 6, then 88%, 92%.
- Early turn (up, seven right): 88% after step 1, 99% after step 8.

## Open tasks
- [ ] Ask organizer for talk length and format.
- [ ] Watch all clips in `slides/video/`. The text on the slides comes from the papers and from sampled frames.
- [x] Re-read Borges and map it to the paper.
- [x] Pick 2–3 short passages for slides (33, 34).
- [ ] Refine the discussion questions.
- [ ] Rehearse with a clock and correct the time table.
- [ ] Find the translator of the Borges PDF. The PDF names none.
- [ ] After 14 January: check that the `memo` session covered nested reasoning (source line on slide 46).
