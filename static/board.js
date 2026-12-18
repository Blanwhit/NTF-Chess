// The chess board. Pieces are only ever moved with transforms, which the graphics card can do
// without the page being laid out or painted again, so they follow the pointer on every frame.
//
// A move can be made by dragging, or by clicking a piece and then its destination.
const FILES = "abcdefgh";
const PIECES = new URL( "img/chesspieces/wikipedia/", import.meta.url ).href;
const SLIDE = { duration: 150, easing: "cubic-bezier(.15, .75, .3, 1)" } // sets off at full speed
const stillness = matchMedia( "(prefers-reduced-motion: reduce)" )

// { e4: "wP", ... }
function parseFen ( fen )
{
    if ( fen === "start" ) fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"
    const pieces = {}
    fen.split( " " )[ 0 ].split( "/" ).forEach( ( row, i ) =>
    {
        let file = 0
        for ( const letter of row )
        {
            if ( letter > "0" && letter < "9" ) { file += Number( letter ); continue }
            const colour = letter === letter.toUpperCase() ? "w" : "b"
            pieces[ FILES[ file++ ] + ( 8 - i ) ] = colour + letter.toUpperCase()
        }
    } )
    return pieces
}

// Settings:
//   position, orientation        a FEN or "start"; "white" or "black"
//   canMove( square, piece )     whether the piece may be picked up
//   onMove( from, to )           plays the move and returns the new FEN, or null when it is not possible
//   onActive( square, held )     the square to show the moves of has changed, or null
export function createBoard ( container, { position, orientation = "white", canMove, onMove, onActive } )
{
    const element = document.createElement( "div" )
    element.className = "board-b72b1"
    container.replaceChildren( element )
    // Marks the square a held piece is over. It moves like the pieces do, as painting the squares
    // again on the way would hold up the piece.
    const marker = document.createElement( "div" )
    marker.className = "marker"

    let size = 0         // of a square, in whole pixels
    let squares = {}     // elements
    let images = {}      // the elements of the pieces, by square
    let drag = null, selected = null, hovered = null, active = null, target = null

    const other = ( a, b ) => Math.abs( FILES.indexOf( a[ 0 ] ) - FILES.indexOf( b[ 0 ] ) ) + Math.abs( a[ 1 ] - b[ 1 ] )

    // Column and row on the screen
    function place ( square )
    {
        const x = FILES.indexOf( square[ 0 ] ), y = 8 - square[ 1 ]
        return orientation === "white" ? [ x, y ] : [ 7 - x, 7 - y ]
    }

    function build ()
    {
        const pieces = Object.entries( images )
        element.replaceChildren()
        squares = {}
        for ( let y = 0; y < 8; y++ )
        {
            const row = document.createElement( "div" )
            row.className = "row-5277c"
            for ( let x = 0; x < 8; x++ )
            {
                const file = FILES[ orientation === "white" ? x : 7 - x ], rank = orientation === "white" ? 8 - y : y + 1
                const name = file + rank, square = document.createElement( "div" )
                square.className = `square-55d63 ${( x + y ) % 2 ? "black-3c85d" : "white-1e1d7"} square-${name}`
                square.dataset.square = name
                if ( y === 7 ) square.insertAdjacentHTML( "beforeend", `<div class="notation-322f9 alpha-d2270">${file}</div>` )
                if ( x === 0 ) square.insertAdjacentHTML( "beforeend", `<div class="notation-322f9 numeric-fc462">${rank}</div>` )
                squares[ name ] = square
                row.append( square )
            }
            row.insertAdjacentHTML( "beforeend", '<div class="clearfix-7da63"></div>' )
            element.append( row )
        }
        element.append( marker )
        pieces.forEach( ( [ name, image ] ) => squares[ name ].append( image ) )
        resize()
    }

    function resize ()
    {
        release()
        size = Math.max( 0, Math.floor( ( container.clientWidth - 1 ) / 8 ) )
        element.style.width = size * 8 + "px"
        element.style.setProperty( "--square", size + "px" )
    }

    function createPiece ( piece )
    {
        // The shadow is on the picture and the movement on the box around it. On the same element,
        // the shadow would be worked out again on every refresh while the piece moves.
        const box = document.createElement( "div" )
        box.className = "piece-417db"
        box.dataset.piece = piece
        box.innerHTML = `<img src="${PIECES}${piece}.png" alt="" draggable="false" data-piece="${piece}">`
        return box
    }

    // Puts a piece on its new square, instead of whatever is there
    function put ( image, to )
    {
        if ( images[ to ] !== image ) images[ to ]?.remove()
        images[ to ] = image
        squares[ to ].append( image )
    }

    // Lets a piece glide to the square it is already on, from a number of pixels away
    function slide ( image, x, y )
    {
        if ( stillness.matches || ( !x && !y ) ) return
        image.classList.add( "moving" )
        image.animate( [ { transform: `translate3d(${x}px, ${y}px, 0)` }, { transform: "none" } ], SLIDE )
            .onfinish = () => image.classList.remove( "moving" )
    }

    // Changes only what is different, so that a piece keeps its element for the whole game
    function setPosition ( fen, animate = true )
    {
        const wanted = parseFen( fen ), gone = [], missing = []
        for ( const square in images ) if ( wanted[ square ] !== images[ square ].dataset.piece ) gone.push( square )
        for ( const square in wanted ) if ( wanted[ square ] !== images[ square ]?.dataset.piece ) missing.push( square )
        if ( !gone.length && !missing.length ) return
        if ( drag && gone.includes( drag.from ) ) release()
        if ( gone.includes( selected ) ) select( null )

        const lifted = gone.map( ( square ) =>
        {
            const image = images[ square ]
            delete images[ square ]
            return { square, image }
        } )
        for ( const square of missing )
        {
            const piece = wanted[ square ]
            const from = lifted.filter( ( { image } ) => image.dataset.piece === piece )
                .sort( ( a, b ) => other( a.square, square ) - other( b.square, square ) )[ 0 ]
            if ( !from ) { put( createPiece( piece ), square ); continue }
            lifted.splice( lifted.indexOf( from ), 1 )
            put( from.image, square )
            const [ x0, y0 ] = place( from.square ), [ x1, y1 ] = place( square )
            if ( animate ) slide( from.image, ( x0 - x1 ) * size, ( y0 - y1 ) * size )
        }
        lifted.forEach( ( { image } ) => image.remove() )
    }

    // ---- Moving pieces ----

    // The moves of a held or chosen piece stay visible; otherwise those of the one under the mouse
    function refresh ()
    {
        const square = drag?.from ?? selected ?? hovered
        if ( square === active ) return
        active = square
        onActive( square, Boolean( drag ) )
    }

    function select ( square )
    {
        squares[ selected ]?.classList.remove( "highlight1-32417" )
        selected = square
        squares[ selected ]?.classList.add( "highlight1-32417" )
    }

    function aim ( square )
    {
        if ( square === target ) return
        target = square
        marker.classList.toggle( "highlight2-9c5d2", Boolean( square ) )
        if ( !square ) return
        const [ x, y ] = place( square )
        marker.style.transform = `translate3d(${x * size}px, ${y * size}px, 0)`
    }

    function squareAt ( { clientX, clientY } )
    {
        const x = Math.floor( ( clientX - drag.left ) / size ), y = Math.floor( ( clientY - drag.top ) / size )
        if ( x < 0 || y < 0 || x > 7 || y > 7 ) return null
        return orientation === "white" ? FILES[ x ] + ( 8 - y ) : FILES[ 7 - x ] + ( y + 1 )
    }

    function follow ( event )
    {
        drag.x = event.clientX - drag.centreX
        drag.y = event.clientY - drag.centreY
        drag.image.style.transform = `translate3d(${drag.x}px, ${drag.y}px, 0)`
        aim( squareAt( event ) )
    }

    // Puts the held piece down where it came from
    function release ()
    {
        if ( !drag ) return
        const { image } = drag
        image.classList.remove( "dragging" )
        image.style.transform = ""
        container.classList.remove( "holding" )
        drag = null
        aim( null )
    }

    function move ( from, to )
    {
        const fen = onMove( from, to )
        if ( !fen ) return false
        const image = images[ from ]
        delete images[ from ]
        put( image, to )
        setPosition( fen ) // for castling, en passant and promotion
        return true
    }

    element.addEventListener( "pointerdown", ( event ) =>
    {
        if ( event.button || drag ) return
        const square = event.target.closest( "[data-square]" )?.dataset.square
        if ( !square ) return
        if ( selected && selected !== square )
        {
            const from = selected
            select( null )
            if ( move( from, square ) ) { active = null; hovered = square; return }
        }
        const image = images[ square ]
        if ( !image || !canMove( square, image.dataset.piece ) ) { select( null ); refresh(); return }

        event.preventDefault()
        element.setPointerCapture( event.pointerId )
        const { left, top } = squares[ square ].getBoundingClientRect(), [ x, y ] = place( square )
        drag = {
            from: square, image, id: event.pointerId, left: left - x * size, top: top - y * size,
            centreX: left + size / 2, centreY: top + size / 2, again: selected === square, away: false,
        }
        image.getAnimations().forEach( ( animation ) => animation.finish() )
        image.classList.add( "dragging" )
        container.classList.add( "holding" )
        select( square )
        active = null // the same moves, but the piece is now held
        follow( event )
        refresh()
    } )

    element.addEventListener( "pointermove", ( event ) =>
    {
        if ( drag?.id !== event.pointerId ) return
        follow( event )
        if ( target !== drag.from ) drag.away = true
    } )

    element.addEventListener( "pointerup", ( event ) =>
    {
        if ( drag?.id !== event.pointerId ) return
        follow( event )
        const { from, image, x, y, again, away } = drag, to = target
        release()
        // Let go where it was: a click, which chooses the piece, or puts it back when it was chosen already
        if ( to === from ) select( again || away ? null : from )
        else
        {
            select( null )
            if ( !to || !move( from, to ) ) slide( image, x, y )
        }
        hovered = to
        active = null
        refresh()
    } )

    element.addEventListener( "pointercancel", () => { release(); select( null ); hovered = null; refresh() } )

    element.addEventListener( "pointerover", ( event ) =>
    {
        if ( drag || event.pointerType === "touch" ) return
        hovered = event.target.closest( "[data-square]" )?.dataset.square ?? null
        refresh()
    } )
    element.addEventListener( "pointerleave", () => { if ( !drag ) { hovered = null; refresh() } } )

    build()
    setPosition( position, false )

    return {
        resize,
        position: setPosition,
        orientation ( side )
        {
            if ( side === orientation ) return
            release()
            orientation = side
            build()
        },
    }
}
