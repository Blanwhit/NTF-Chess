// The puzzle in How to Play
import { createPuzzle } from "./puzzle-game.js";

const kings = document.querySelectorAll( ".puzzle-bar .bar-king" ) // White first
const message = document.getElementById( "puzzle-message" )
const restart = document.getElementById( "puzzle-restart" )
const texts = {
    start: "White to move.",
    wrong: "That doesn't win in two moves. Try again.",
    right: "Black is moving.",
    answer: "Right! The king ran to c7. Now finish it.",
    end: "White wins by altruism!",
}

const puzzle = createPuzzle( {
    container: document.getElementById( "puzzle-board" ),
    lightning: document.getElementById( "puzzle-lightning" ),
    onMove ( move, score, change )
    {
        window.dispatchEvent( new CustomEvent( "ntf:sound", { detail: move.captured ? "capture" : "move" } ) )
        if ( Math.abs( change ) < 0.15 ) return // no more than a check
        const king = kings[ change > 0 ? 0 : 1 ]
        king.classList.remove( "blessed" )
        void king.offsetWidth // restart the animation
        king.classList.add( "blessed" )
    },
    onTakeBack: () => kings.forEach( ( king ) => king.classList.remove( "blessed" ) ),
    onChange ( what )
    {
        message.textContent = texts[ what ]
        restart.hidden = what === "start"
        if ( what === "end" ) window.dispatchEvent( new CustomEvent( "ntf:sound", { detail: "win" } ) )
    },
} )

// These are the only moves of White that win in time, and Black takes the queen at once only if there is
// no other move
puzzle.load( { fen: "8/Pk6/2p5/2B5/2P5/1P3p2/5K2/3b4 w - - 0 1", score: 0.81, moves: [ "a7a8", "b7c7", "a8c8", "c7c8" ] } )
restart.onclick = () => puzzle.restart()
