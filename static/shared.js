// What the game and the puzzle in How to Play have in common

// How far the lightning moves for each point, and how far it is from the middle when its outline
// meets the circle around a king, which wins the game. Both are in --u, which is an 80th of the bar.
const LIGHTNING_STEP = 3.6
const LIGHTNING_REACH = 28.3
export const WINNING_SCORE = LIGHTNING_REACH / LIGHTNING_STEP

export function moveLightning ( lightning, score )
{
    // Touches a king if the game is won, and leaves a gap that can be seen if it is only close
    const won = Math.abs( score ) >= WINNING_SCORE
    const distance = won ? LIGHTNING_REACH + 0.2 : Math.min( Math.abs( score ) * LIGHTNING_STEP, LIGHTNING_REACH - 0.3 )
    lightning.style.transform = `translateX(calc(-50% - ${Math.sign( score ) * distance} * var(--u)))`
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
