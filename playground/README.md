# Playground: inverse inverse planning

An interactive page for our own understanding of Chandra et al. (2023). It is not part of the talk.

To start it, double-click `index.html`. It needs no server and no internet.

| Tab | Content |
|---|---|
| Kitchen | Move the characters yourself, let the planner act, or let the storyteller search. The audience model updates after each move. |
| Experiment 1 | You are the participant. The page compares your answers with the paper. |
| Hill and mime | Honest hoppers and a mime, the viewer's two simulations, and a live rehearsal. |
| Spy story | Borges as inverse inverse planning. |

## What is real and what is a dummy value

- **Kitchen:** the page computes everything live. The maze, costs, β, γ, hypotheses and most objectives come from the authors' code. For 1506 states of one mind, our Q-values differ from their Python by at most 0.000005 (12 iterations).
- **Changes in the search:** we use 200 random scenes, not 500. The two flashback goals have a stronger weight on the last push, because our beam is narrower.
- **Characters in character (our addition, on by default in the storyteller):** the authors' score only adds beliefs. When the audience is sure, a turn in which nothing happens gets full marks, so their best scripts often end with two characters that stand still. We subtract points for actions that do not fit the believed minds, for turns without any action, and for repeated slips. Remove the check mark to see the score of the paper. Experiment 1 always uses the score of the paper.
- **Flashbacks:** the authors' score does not ask if the last push fits the believed robot. Without this question, the best “help” story often shows a helper that makes an unhelpful push. With the check mark, the believed robot must really want to push. Two more changes: the past is short (5 turns), and for “help” we put the table in the passage between the tiles, because both tiles are on the left and a push to the right can only help on a detour (as in Figure 4G of the SIGGRAPH version).
- **Hill:** the physics and the trained controllers come from the authors. We optimize the mime with Adam and a weight of 60, not with their settings. The sharpness of the viewer's eye is a dummy value.
- **Spy story:** all probabilities are dummy values, set by hand.

## Files

- `js/engine.js`: kitchen model, value iteration, Bayes' rule, beam search. `js/hill.js`: hopper physics with a hand-written gradient.
- `js/hill-data.js`: the authors' networks. Git-ignored, because their repository has no licence. To get the file, run `python tools/get-hill-data.py`.
- `js/tracks-data.js`: the three hopper performances. To make them again, run `node tools/bake-mime.js` (some minutes).
- `test.js`: checks for both models. Run `node test.js`.
- `vendor/`: three.js 0.188 (MIT) and the font Bricolage Grotesque (OFL).
