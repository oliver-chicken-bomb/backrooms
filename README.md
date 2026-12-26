# Backrooms 💡 Design Decisions & Iteration

Backrooms is a first-person horror game set in Level 0: endless yellow rooms, old wet carpet and buzzing lights. You walk around, get lost and try to find the way out. It runs in the browser with plain HTML, CSS and JavaScript. No libraries and no image files.

_This story comes from my old notes for the game, not from the build chat. Some parts of the game changed after I wrote those notes, so I added what the game does now._

---

## 🫥 The emptiness is the scary part

My first plan for Level 0 was psychological horror, not action horror. These were the goals:

- Isolation, repetition and getting lost are the whole experience
- No monsters, no chase scenes, no guns
- The emptiness is the terror

I got the idea from Kane Pixels' Backrooms videos, liminal space photos, dead malls and analog horror.

In the first version there was no way to win. Getting lost *was* the game. A **Time Lost** clock in the top left counts up from `00:00:00` so you know how long you've been stuck in there.

---

## 🐢 Slow on purpose

I wanted moving around to feel heavy and tiring, so the first version had:

- **No mouse look.** You turn with the keyboard, slow.
- **No sprinting.** One speed, and it's very slow.
- **No jump.** You're trapped.

That changed later (see the last part).

---

## 🗺️ A new maze every time

The map is made by the code each time you load the page, so you can't learn it. In the first version it was a 40 by 40 grid of walls with random gaps punched through for doorways, plus an open space around where you start.

Now it's bigger: a 60 by 60 map with up to 30 rooms of different sizes, joined by hallways. About one in four hallways is two tiles wide.

---

## 🟨 No pictures, just code

Every texture gets drawn by the code when the game starts.

| Surface | What it looks like |
| --- | --- |
| Wallpaper | Faded yellow with stripes, stains and water damage |
| Carpet | Dark, damp brown with worn spots and moisture stains |
| Ceiling | Off-white tiles with little holes and water stains |

The 3D view comes from a raycaster: the game shoots out a line for each column of the screen to see how far away the wall is, then draws that wall slice taller or shorter.

---

## 🔦 Lights that don't work right

Each ceiling light has its own brightness and flicker speed, and sometimes it blinks off and back on. Some lights are broken: they stay dim and stutter and never turn all the way on. The farther you get from a light, the darker the room.

To make it look like old camera footage, I added:

- A dark **vignette** around the edges of the screen
- A red and blue **color split** on the edges of things
- **VHS scanlines**, plus a random line of brightness that flickers across now and then

---

## 🏹 Then the game got a way out (and something else)

My old notes had a list of ideas for later. One of them was "Entities: rare, distant, never confirmed." The game went further than that. Here's what it does now:

- After you wander for **90 seconds**, hand-painted arrows show up on the walls. Follow them to find the **EXIT**. Reach it and you get **YOU ESCAPED**.
- When you pass the 5th arrow, a short cutscene plays and an entity shows up **right behind you**.
- The entity wanders around the map. If it gets close, it chases you, a little faster than you walk. If it touches you, you get **CONSUMED**. Click to try again.
- You can **sprint** now. Press Shift to turn it on. The sprint bar empties in 8 seconds and takes 16 seconds to fill back up, and you can only start sprinting when it's at least half full.

| Key | What it does |
| --- | --- |
| W / ↑ | Walk forward |
| S / ↓ | Walk backward |
| A / ← and D / → | Turn |
| Shift | Sprint on or off |

So the "no monsters, no chase" rule didn't last. Would you have kept the game empty, or added the entity too?

---

## 🚪 What's still on the list

These ideas from my notes aren't in the game yet:

- Sound: the hum of the lights, a far-off air vent, muffled footsteps
- Weird shapes that shouldn't be possible
- A minimap (maybe, since it would make you less lost)
- Saving your time between visits
- Room signs and labels
- Wall details like outlet plates, phone jacks and rips in the wallpaper
