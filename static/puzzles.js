// The Puzzles page: a random puzzle from the library, which has not been shown before if possible
import { PUZZLES } from "./puzzle-library.js";
import { createPuzzle, writeSolution } from "./puzzle-game.js";

const SEEN = "ntfchess_puzzles_seen"
const byId = ( id ) => document.getElementById( id )
const title = byId( "puzzle-title" ), goal = byId( "puzzle-goal" ), message = byId( "puzzle-message" )
const panel = byId( "puzzle-panel" ), solution = byId( "puzzle-solution" ), solutionMoves = byId( "puzzle-moves" )
const moves = ( number ) => `${number} move${number === 1 ? "" : "s"}`

let number = 0, current = null

function show ( { side, how } )
{
    solutionMoves.textContent = writeSolution( current )
    byId( "puzzle-result" ).textContent = `${side} wins by ${how}.`
    solution.hidden = false
    panel.classList.add( "done" )
}

function hideSolution ()
{
    solution.hidden = true
    panel.classList.remove( "done" )
}

const puzzle = createPuzzle( {
    container: byId( "myBoard" ),
    lightning: byId( "lightning" ),
    // The effects and the windows of the chapel follow these
    onMove: ( { to, color, captured }, score, delta ) => window.dispatchEvent( new CustomEvent( "ntf:move", {
        detail: { to, colour: color, captured, score, delta }
    } ) ),
    onTakeBack: ( score ) => window.dispatchEvent( new CustomEvent( "ntf:score", { detail: score } ) ),
    onChange ( what, detail )
    {
        const { side, san, left, shown } = detail
        message.dataset.mood = what === "wrong" ? "wrong" : what === "end" && !shown ? "solved" : ""
        if ( what === "start" )
        {
            hideSolution()
            goal.textContent = `${side} wins in ${moves( left )}, by checkmate or by altruism. There is no luck here.`
            message.textContent = `${side} to move.`
        }
        if ( what === "wrong" ) message.textContent = `Wrong move! ${san} doesn't win in ${moves( left )}. Try again.`
        if ( what === "right" ) message.textContent = `Right! ${side} is moving.`
        if ( what === "answer" ) message.textContent = `Right! ${side} played ${san}. Win in ${moves( left )}.`
        if ( what === "end" )
        {
            message.textContent = shown ? "That was the solution." : "Solved!"
            show( detail )
            if ( !shown ) window.dispatchEvent( new CustomEvent( "ntf:sound", { detail: "win" } ) )
        }
    },
} )

function open ( next )
{
    number = next
    const [ position, score, line ] = PUZZLES[ number - 1 ].split( "|" )
    current = { fen: position + " 0 1", score: Number( score ), moves: line.split( " " ) }
    title.textContent = `Puzzle ${number}`
    byId( "puzzle-count" ).textContent = `of ${PUZZLES.length}`
    // The address leads to this puzzle, for a reload or a friend
    if ( location.hash !== "#" + number ) history.replaceState( null, "", "#" + number )
    puzzle.load( current )
}

function openRandom ()
{
    let seen = []
    try { seen = JSON.parse( localStorage.getItem( SEEN ) ) ?? [] }
    catch { /* not a list: start anew */ }
    const all = PUZZLES.map( ( _, i ) => i + 1 )
    let unseen = all.filter( ( n ) => !seen.includes( n ) )
    if ( !unseen.length ) { seen = []; unseen = all.filter( ( n ) => n !== number ) }
    const next = unseen[ Math.floor( Math.random() * unseen.length ) ]
    localStorage.setItem( SEEN, JSON.stringify( [ ...seen, next ] ) )
    open( next )
}

// The number in the address, if there is one
function openAddress ()
{
    const wanted = Number( location.hash.slice( 1 ) )
    if ( Number.isInteger( wanted ) && wanted >= 1 && wanted <= PUZZLES.length ) open( wanted )
    else openRandom()
}

byId( "next_btn" ).onclick = openRandom
byId( "restart_btn" ).onclick = () => puzzle.restart()
byId( "solution_btn" ).onclick = () => puzzle.showSolution()
window.addEventListener( "hashchange", openAddress )
openAddress()
