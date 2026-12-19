// The puzzle in How to Play. It has the rules of the game, but not the luck, so that it always goes the same way.
import { updateAltruismScore } from "./altruism.js";
import { createBoard } from "./board.js";
import { WINNING_SCORE, createMoveHints, moveLightning } from "./shared.js";

const START = "8/Pk6/2p5/2B5/2P5/1P3p2/5K2/3b4 w - - 0 1"
const START_SCORE = 0.81
// White's moves and Black's answers. These are the only moves of White that win in time, and Black
// takes the queen at once only if there is no other move.
const SOLUTION = [
    { from: "a7", to: "a8", answer: "Kc7", message: "Right! The king ran to c7. Now finish it." },
    { from: "a8", to: "c8", answer: "Kxc8", message: "White wins by altruism!" },
]
const ANSWER_DELAY = 700
const RETRY_DELAY = 1100

const container = document.getElementById( "puzzle-board" )
const lightning = document.getElementById( "puzzle-lightning" )
const kings = document.querySelectorAll( ".puzzle-bar .bar-king" ) // White first
const scoreText = document.getElementById( "puzzle-score" )
const message = document.getElementById( "puzzle-message" )
const restart = document.getElementById( "puzzle-restart" )

const game = new Chess( START )
const showMoves = createMoveHints( container, game )
let board = null, score = START_SCORE, step = 0, timer = 0

function setScore ( value )
{
    const change = value - score
    score = value
    moveLightning( lightning, score )
    scoreText.textContent = score >= WINNING_SCORE ? "The lightning has reached White's king"
        : `White is ${score.toFixed( 2 )} points ahead`
    if ( Math.abs( change ) < 0.15 ) return // no more than a check
    const king = kings[ change > 0 ? 0 : 1 ]
    king.classList.remove( "blessed" )
    void king.offsetWidth // restart the animation
    king.classList.add( "blessed" )
}

function play ( move )
{
    setScore( updateAltruismScore( move, game, score, 1 ) )
    return game.fen()
}

// Runs after a pause, in which no piece can be picked up
function later ( delay, action )
{
    timer = setTimeout( () => { timer = 0; action() }, delay )
}

function onMove ( from, to )
{
    const before = score, move = game.move( { from, to, promotion: "q" } )
    if ( !move ) return null
    showMoves( null )
    restart.hidden = false
    const fen = play( move ), { from: start, to: end, answer, message: reply } = SOLUTION[ step ]
    if ( from === start && to === end )
    {
        message.textContent = "Black is moving."
        later( ANSWER_DELAY, () =>
        {
            board.position( play( game.move( answer ) ) )
            step++
            message.textContent = reply
        } )
    }
    else
    {
        message.textContent = "That doesn't win in two moves. Try again."
        later( RETRY_DELAY, () =>
        {
            game.undo()
            board.position( game.fen() )
            kings.forEach( ( king ) => king.classList.remove( "blessed" ) )
            score = before
            setScore( before )
        } )
    }
    return fen
}

function reset ()
{
    clearTimeout( timer )
    timer = step = 0
    game.load( START )
    showMoves( null )
    board.position( START )
    kings.forEach( ( king ) => king.classList.remove( "blessed" ) )
    score = START_SCORE
    setScore( score )
    message.textContent = "White to move."
    restart.hidden = true
}

restart.onclick = reset

// The board has no size until How to Play is opened, so it is only made then
new ResizeObserver( () =>
{
    if ( !container.clientWidth ) return
    if ( board ) { board.resize(); return }
    board = createBoard( container, {
        position: START,
        canMove: ( square, piece ) => piece[ 0 ] === "w" && !timer && step < SOLUTION.length,
        onMove,
        onActive: ( square ) => showMoves( timer || step === SOLUTION.length ? null : square ),
    } )
    reset()
} ).observe( container )
