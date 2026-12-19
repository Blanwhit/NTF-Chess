// Plays a puzzle on a board: the one in How to Play, and those on the Puzzles page. A puzzle has the rules of
// the game, but not the luck, so that it always goes the same way.
import { updateAltruismScore } from "./altruism.js";
import { createBoard } from "./board.js";
import { WINNING_SCORE, createMoveHints, moveLightning } from "./shared.js";

const ANSWER_DELAY = 700
const RETRY_DELAY = 1100
const SOLUTION_DELAY = 1000

const squares = ( move ) => ( { from: move.slice( 0, 2 ), to: move.slice( 2, 4 ), promotion: "q" } )
const sideName = ( side ) => ( side === "w" ? "White" : "Black" )

export function describeScore ( score )
{
    if ( Math.abs( score ) >= WINNING_SCORE ) return `The lightning has reached ${score > 0 ? "White" : "Black"}'s king`
    if ( Math.abs( score ) < 0.005 ) return "Neither side is ahead"
    return `${score > 0 ? "White" : "Black"} is ${Math.abs( score ).toFixed( 2 )} points ahead`
}

// "1. a8=Q+ Kc7 2. Qc8+ Kxc8"
export function writeSolution ( { fen, moves } )
{
    const game = new Chess( fen )
    let text = "", number = 1
    moves.forEach( ( move, i ) =>
    {
        if ( game.turn() === "w" ) text += `${number}.\u00a0` // stays with its move
        else if ( i === 0 ) text += "1...\u00a0"
        if ( game.turn() === "b" ) number++
        text += game.move( squares( move ) ).san + " "
    } )
    return text.trim()
}

// Settings:
//   container, lightning, scoreText   elements
//   onMove( move, score, change )     a move was played, by either side
//   onTakeBack( score )               a wrong move was taken back
//   onChange( what, detail )          what happened, for the texts around the board:
//       start      { side }                 the puzzle is at its beginning
//       wrong      { san, left }            the move does not win in the number of moves that are left
//       right      { side }                 the other side is about to answer
//       answer     { san, side, left }      it has answered
//       end        { side, how, shown }     won by "checkmate" or "altruism"; `shown` if by the solution
export function createPuzzle ( { container, lightning, scoreText, onMove, onTakeBack, onChange } )
{
    const game = new Chess()
    const showMoves = createMoveHints( container, game )
    let puzzle = null, board = null, side = "w", score = 0, step = 0, timer = 0, over = true

    // Own moves from here to the end
    const left = () => Math.ceil( ( puzzle.moves.length - step ) / 2 )

    function setScore ( value )
    {
        score = value
        moveLightning( lightning, score )
        scoreText.textContent = describeScore( score )
    }

    // Runs after a pause, in which no piece can be picked up
    function later ( delay, action )
    {
        timer = setTimeout( () => { timer = 0; action() }, delay )
    }

    function addPoints ( move )
    {
        const before = score
        setScore( updateAltruismScore( move, game, score, 1 ) )
        onMove( move, score, score - before )
    }

    // Plays the next move of the solution on the board
    function playNext ()
    {
        const move = game.move( squares( puzzle.moves[ step++ ] ) )
        board.position( game.fen() )
        addPoints( move )
        return move
    }

    function end ( shown )
    {
        over = true
        onChange( "end", { side: sideName( side ), how: game.in_checkmate() ? "checkmate" : "altruism", shown } )
    }

    function tryMove ( from, to )
    {
        const before = score, move = game.move( { from, to, promotion: "q" } )
        if ( !move ) return null
        showMoves( null )
        const fen = game.fen()
        addPoints( move )
        if ( from + to !== puzzle.moves[ step ] )
        {
            onChange( "wrong", { san: move.san, left: left() } )
            later( RETRY_DELAY, () =>
            {
                game.undo()
                board.position( game.fen() )
                setScore( before )
                onTakeBack( score )
            } )
            return fen
        }
        step++
        if ( step === puzzle.moves.length ) { end( false ); return fen }
        onChange( "right", { side: sideName( game.turn() ) } )
        later( ANSWER_DELAY, () =>
        {
            const answer = playNext()
            if ( step === puzzle.moves.length ) end( false )
            else onChange( "answer", { san: answer.san, side: sideName( answer.color ), left: left() } )
        } )
        return fen
    }

    function restart ( animate = true )
    {
        clearTimeout( timer )
        timer = step = 0
        over = false
        showMoves( null )
        game.load( puzzle.fen )
        side = game.turn()
        board.orientation( side === "w" ? "white" : "black" )
        board.position( puzzle.fen, animate )
        setScore( puzzle.score )
        onTakeBack( score )
        onChange( "start", { side: sideName( side ), left: left() } )
    }

    // The board may have no size yet, like while How to Play is closed, so it is only made when it has one
    new ResizeObserver( () =>
    {
        if ( !container.clientWidth ) return
        if ( board ) { board.resize(); return }
        const free = () => !timer && !over
        board = createBoard( container, {
            position: puzzle.fen,
            canMove: ( square, piece ) => piece[ 0 ] === side && free(),
            onMove: tryMove,
            onActive: ( square ) => showMoves( free() ? square : null ),
        } )
        restart( false )
    } ).observe( container )

    return {
        // { fen, score, moves: [ "a7a8", ... ] }, where the moves are those of both sides
        load ( next )
        {
            puzzle = next
            if ( board ) restart( false )
        },
        restart,
        // Plays the solution on the board, from the beginning
        showSolution ()
        {
            restart()
            over = true
            const next = () =>
            {
                playNext()
                if ( step === puzzle.moves.length ) end( true )
                else later( SOLUTION_DELAY, next )
            }
            later( SOLUTION_DELAY, next )
        },
    }
}
