/* ===========================================================
   CRUMPLE — the trick shots, six to a room.
   bin: [x, y, z]; slide: [how far, how fast]; via: what it must
   touch on the way in. Every one was checked to be possible.
   =========================================================== */

(function (root) {
  'use strict';

  root.Tricks = [
    { room: 'office', name: 'Warm-up', say: 'No wind. Just get it in.', bin: [0, 0, -2.9], wind: 0 },
    { room: 'office', name: 'Sidestep', say: 'The bin won’t sit still.', bin: [0, 0, -3.1], wind: 0, slide: [0.38, 1.3] },
    { room: 'office', name: 'Coffee break', say: 'Cups are heavy. They also bounce.', bin: [-0.35, 0, -3.7], wind: 3.4, thing: 'cup' },
    { room: 'office', name: 'High shelf', say: 'The bin’s up on the cupboard.', bin: [0.83, 0.66, -5.70], wind: 0, fans: false },
    { room: 'office', name: 'Against the wall', say: 'Flick harder: bounce it off the wall and in.', bin: [-0.30, 0, -5.70], wind: 0, via: 'wall', fans: false },
    { room: 'office', name: 'Full blast', say: 'Somebody turned the fan right up.', bin: [0, 0, -3.3], wind: 5.8 },

    { room: 'classroom', name: 'Long division', say: 'Further than it looks.', bin: [0.2, 0, -4.7], wind: 1.2 },
    { room: 'classroom', name: 'Paper plane', say: 'Slow and floaty. Mind the wind.', bin: [0, 0, -3.1], wind: -1.6, thing: 'plane' },
    { room: 'classroom', name: 'Off the skirting', say: 'Flick harder: bounce it off the wall and in.', bin: [0.25, 0, -5.70], wind: 0, via: 'wall', fans: false },
    { room: 'classroom', name: 'Top of the class', say: 'On top of the bookshelf.', bin: [1.04, 0.70, -5.70], wind: 0, fans: false },
    { room: 'classroom', name: 'Pendulum', say: 'Wait for it.', bin: [0, 0, -3.4], wind: 2.2, slide: [0.5, 1.7] },
    { room: 'classroom', name: 'Banana skin', say: 'It flops where it lands.', bin: [0.3, 0, -3.9], wind: -4.4, thing: 'banana' },

    { room: 'rooftop', name: 'Night air', say: 'A steady breeze.', bin: [0, 0, -3.2], wind: 2.6, steady: true },
    { room: 'rooftop', name: 'Over the edge', say: 'Miss long and it’s gone.', bin: [-0.1, 0, -5.40], wind: 0, fans: false },
    { room: 'rooftop', name: 'Brickwork', say: 'Flick harder: bounce it off the bricks and in.', bin: [0.30, 0, -5.70], wind: 0, via: 'wall', fans: false },
    { room: 'rooftop', name: 'Gusts', say: 'Throw when it drops.', bin: [0, 0, -3.3], wind: -4.2 },
    { room: 'rooftop', name: 'Night flight', say: 'A paper plane, in this weather.', bin: [0.1, 0, -3.3], wind: 2.6, thing: 'plane', steady: true },
    { room: 'rooftop', name: 'Runaway', say: 'Fast bin, stiff breeze.', bin: [0, 0, -3.2], wind: 3.2, slide: [0.45, 2.5], steady: true },

    { room: 'train', name: 'Mind the gap', say: 'The bin slides as the train leans.', bin: [0, 0, -3.3], wind: 1.0, slide: [0.32, 1.1], steady: true },
    { room: 'train', name: 'End of the car', say: 'All the way down the aisle.', bin: [0, 0, -5.1], wind: 0.6, steady: true },
    { room: 'train', name: 'Doors closing', say: 'Flick harder: bounce it off the doors and in.', bin: [0.05, 0, -5.70], wind: 0, via: 'door', fans: false },
    { room: 'train', name: 'Trolley', say: 'A coffee cup, on the move.', bin: [0, 0, -3.8], wind: -3.6, slide: [0.36, 1.9], thing: 'cup' },
    { room: 'train', name: 'Seat’s taken', say: 'The bin’s got a seat of its own.', bin: [-1.12, 0.45, -5.02], wind: 0, fans: false },
    { room: 'train', name: 'Last stop', say: 'Everything at once. Good luck.', bin: [0, 0, -4.2], wind: 4.4, slide: [0.45, 2.2] },
  ];
})(typeof module === 'object' && module.exports ? module.exports : self);
