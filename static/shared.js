// What the game and the puzzle in How to Play have in common

// Altruism points that win the game. The puzzles in puzzle-library.js depend on it.
export const WINNING_SCORE = 8

// Whether a score wins the game, for White if positive. It counts as the bar shows it, with two decimals.
export function isWinningScore ( score )
{
    return Number( Math.abs( score ).toFixed( 2 ) ) >= WINNING_SCORE
}

// Whether a player is checkmated, but wins by altruism with the same move. That is a draw.
export function isAltruisticMate ( game, score )
{
    return game.in_checkmate() && isWinningScore( score ) && ( game.turn() === "w" ) === ( score > 0 )
}

// Moves the lightning to a score, and writes the score above the bar. At the winning score its outline meets
// the circle around a king, which is --reach from the middle of the bar (see index.css).
export function moveLightning ( lightning, score )
{
    // Touches a king if the game is won, and leaves a gap that can be seen if it is only close
    const part = Math.abs( score ) / WINNING_SCORE
    const distance = isWinningScore( score ) ? "(var(--reach, 28.3 * var(--u)) + .2 * var(--u))"
        : `min(${part} * var(--reach, 28.3 * var(--u)), var(--reach, 28.3 * var(--u)) - .3 * var(--u))`
    lightning.style.transform = `translateX(calc(-50% - ${Math.sign( score )} * ${distance}))`

    const number = Math.abs( score ).toFixed( 2 ), text = lightning.parentElement.querySelector( ".bar-score" )
    if ( !text ) return
    const ahead = number === "0.00" ? "" : score > 0 ? "white" : "black"
    text.textContent = { "": "", white: "+", black: "\u2212" }[ ahead ] + number
    text.dataset.ahead = ahead // gives it the colour of that king
}

// Lit like stained glass
const WHITE_SQUARE = "radial-gradient(circle, #e8f0ff 0%, #9db9f2 55%, #6f92dc 100%)"
const BLACK_SQUARE = "radial-gradient(circle, #6f92e6 0%, #2f53ad 60%, #1d3880 100%)"

// Returns a function that highlights a square and the squares its piece can go to, instead of the previous ones
export function createMoveHints ( container, game )
{
    let lit = []

    function light ( square )
    {
        const element = container.querySelector( ".square-" + square )
        element.style.background = element.classList.contains( "black-3c85d" ) ? BLACK_SQUARE : WHITE_SQUARE
        lit.push( element )
    }

    return function showMoves ( square )
    {
        lit.forEach( ( element ) =>
        {
            element.style.background = ""
            element.classList.remove( "movable" )
        } )
        lit = []
        if ( !square ) return

        const moves = game.moves( { square, verbose: true } )
        if ( moves.length === 0 ) return
        light( square )
        lit[ 0 ].classList.add( "movable" )
        moves.forEach( ( move ) => light( move.to ) )
    }
}
