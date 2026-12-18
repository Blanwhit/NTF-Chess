import { updateAltruismScore } from "./altruism.js";

let board = null
const game = new Chess()
let altruism_score = 0
let gameDat = {}
let socket = null
let roomName = ""
var id = 0
const $status = $( "#status" )
const $fen = $( "#fen" )
const $pgn = $( "#pgn" )
const modeBtn = document.getElementById( "mode_btn" );
const altruismLightning = document.getElementById( "lightning" )
const gameOverSubheading = document.getElementById( "game-over-subheading" )
const darken_board = document.getElementById( "darken_board" )
// The site is not always served from the domain root (e.g. on GitHub Pages)
const basePath = new URL( "../", import.meta.url ).pathname
var isMultiplayer = window.location.href.includes( "/multiplayer" )


try
{
    if (isMultiplayer) { askRoomName().then(initializeMultiplayer) }
    else { initializeBoard(); }
}
catch ( err ) { console.log( err ) }

// Resolves to the name, or to null when cancelled, like prompt() does
function askRoomName() {
    const dialog = document.getElementById("room-dialog");
    const input = document.getElementById("room-name");
    document.getElementById("room-cancel").onclick = () => dialog.close("");
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
        dialog.onclose = () => resolve(dialog.returnValue === "ok" ? input.value : null);
    });
}

function initializeMultiplayer(name) {
    socket = io();
    roomName = name;
    socket.emit("join_game", { room: roomName });

    socket.on("player_joined", (data) => updateGame(data));
    socket.on("joined_match", (data) => updateGame(data, true));
    socket.on("connect", () => socket.emit("message", { message: "I'm connected!" }));
    socket.on("game_update", (data) => updateGame(data, false, true));
}

function updateGame(data, existingMatch = false, update = false) {
    console.log("Game update:", data);
    roomName = existingMatch ? data["game"]["room"] : roomName;
    if (!update) { gameDat = existingMatch ? data["game"] : data; }
    else { gameDat["game"] = data }

    id = existingMatch ? data["user_id"] : id;

    if (gameDat && gameDat[ "game" ])
    {
        const fen = gameDat["game"]["board"]; 
        const orientation = (gameDat["white"] === id) ? "white" : "black";
        if (!update) { 
            initializeBoard();
            board.orientation(orientation);
        }
        game.load(fen);
        board.position(fen);
        $status.html(gameDat["game"]["status"]);
        $fen.html(board);
        showRemoteGameOver(gameDat["game"]["status"]);
    }
}

// Shows the game over screen when the game was ended by the other player
function showRemoteGameOver(status) {
    if (game.game_over()) { getStatusMessage(altruism_score) }
    else if (status.includes("won by altruism")) {
        handleGameOver("a", status.includes("white won") ? "b" : "w", altruism_score)
    }
}

function onDragStart ( source, piece, position, orientation )
{
    // do not pick up pieces if the game is over
    if ( game.game_over() ) return false

    // only pick up pieces for the side to move
    if ( ( game.turn() === "w" && piece.search( /^b/ ) !== -1 ) ||
        ( game.turn() === "b" && piece.search( /^w/ ) !== -1 ) )
    {
        return false
    }

    document.body.style.cursor = "grabbing";
}

function onDrop ( source, target )
{
    // see if the move is legal
    const move = game.move( {
        from: source,
        to: target,
        promotion: "q" // NOTE/TODO: always promote to a queen for simplicity, need to add other piece promotions
    } )

    // illegal move
    if ( move === null )
    {
        document.body.style.cursor = "default";
        removeGreySquares()
        return "snapback"
    }
    console.log( move ) 

    // Note to add temporary move functionality in the future
    // Check if it"s the player"s turn
    if ( isMultiplayer )
    {
        const isPlayerTurn =
            ( gameDat[ "game" ][ "status" ].includes("White to move") && id == gameDat[ "white" ] ) ||
            ( gameDat[ "game" ][ "status" ].includes("Black to move") && id != gameDat[ "white" ] );
        if ( !isPlayerTurn )
        {
            game.undo()
            document.body.style.cursor = "default";
            removeGreySquares()
            return "snapback"
        }
        // If not the player"s turn, redden the board
        //if (!isPlayerTurn) { reddenBoard(); }
    }

    document.body.style.cursor = "default";
    removeGreySquares()
    
    const previous_score = altruism_score
    altruism_score = updateAltruismScore( move, game, altruism_score )
    window.dispatchEvent( new CustomEvent( "ntf:move", {
        detail: {
            to: move.to,
            colour: move.color,
            captured: move.captured,
            score: altruism_score,
            delta: altruism_score - previous_score
        }
    } ) )
    updateAltruismDisplay(altruism_score)
    updateStatus( altruism_score )
    console.log( altruism_score )
    // TODO: Show exact score upon hovering over lightning

    // TODO: The piece of code above should be run at the beginning of a game to initialize the position of the lightning.
    // For now, the score is always 0 so it is redundant, but once the odds system is implemented this should be run at the beginning of every game.
}

function updateAltruismDisplay(altruism_score) 
{
    let adjustment = altruism_score;
    adjustment = Math.max(-10, Math.min(10, adjustment));
    altruismLightning.style.transform = `translateX(calc(-50% - ${adjustment * 3.6} * min(1vh , 1vw)))`;
}

// update the board position after the piece snap
// for castling, en passant, pawn promotion
function onSnapEnd ()
{
    removeGreySquares()
    board.position( game.fen() )
    document.body.style.cursor = "default";
}

function handleGameOver ( result, loser, altruism_score )
{
    // Result:
    // c - Checkmate
    // a - Win by altruism
    // dr - Draw by repetition
    // d50 - Draw by 50-move rule
    // dim - Draw by insufficient material
    // ds - Draw by stalemate
    // TODO: Add a draw offering and a resign button

    var winner = [ "Black", "White" ][ +( loser === "b" ) ]

    const gameOverMessages = {
        "c": `${winner} wins by checkmate with an altruism score of ${altruism_score.toFixed(2)}.`,
        "a": `${winner} wins by altruism.`,
        "dr": `Draw by threefold repetition with an altruism score of ${altruism_score.toFixed(2)}.`,
        "d50": `Draw by the 50-move rule with an altruism score of ${altruism_score.toFixed(2)}.`,
        "dim": `Draw by insufficient material with an altruism score of ${altruism_score.toFixed(2)}.`,
        "ds": `Draw by stalemate with an altruism score of ${altruism_score.toFixed(2)}.`
    };
    console.log(gameOverMessages[result])
    window.dispatchEvent( new CustomEvent( "ntf:gameover", { detail: { result, winner } } ) )
    try
    {
        gameOverSubheading.innerHTML = gameOverMessages[result]

    darken_board.style.display = "block";
    setTimeout( () =>
    {
        darken_board.style.opacity = 1;
    }, 10 );
    }
    catch { console.error("gameOverSubheading element not found in the DOM.")}
    // TODO: Update player ratings here
}

function getStatusMessage(altruism_score) 
{
    var status = ""
    let moveColor = ( game.turn() === "b" ) ? "Black" : "White";

    // checkmate?
    if ( game.in_checkmate() )
    {
        status = `Game over, ${moveColor} is in checkmate.`;
        handleGameOver( "c", game.turn(), altruism_score )
    }

    // draw?
    else if ( game.in_draw() )
    {
        status = "Game over, drawn position"

        // Handle draw with correct condition
        if ( game.in_stalemate() )
        {
            handleGameOver( "ds", 0, altruism_score )
        }
        else if ( game.insufficient_material() )
        {
            handleGameOver( "dim", 0, altruism_score )
        }
        else if ( game.in_threefold_repetition() )
        {
            handleGameOver( "dr", 0, altruism_score )
        }
        else
        {
            handleGameOver( "d50", 0, altruism_score )
        }
    }

    // win by altruism?
    else if ( 10 <= altruism_score || -10 >= altruism_score ) 
    {
        console.log( 'test' )
        if ( altruism_score >= 10 )
        {
            status = "Game over, white won by altruism"
            handleGameOver( "a", "b", altruism_score )
        }
        else
        {
            status = "Game over, black won by altruism"
            handleGameOver( "a", "w", altruism_score )
        }
    }

    // game still on
    else
    {
        status = moveColor + " to move"

        // check?
        if ( game.in_check() )
        {
            status += ", " + moveColor + " is in check"
        }
    }
    return status
}


function updateStatus ( altruism_score )
{
    let status = getStatusMessage(altruism_score)

    $status.html( status )
    $fen.html( game.fen() )
    $pgn.html( game.pgn() )
    if ( isMultiplayer )
    {
        socket.emit( "make_move", { status: status, board: game.fen() }, roomName)
        console.log( status, game.pgn() )
    }
}

// Lit like stained glass
const whiteSquareGrey = "radial-gradient(circle, #e8f0ff 0%, #9db9f2 55%, #6f92dc 100%)"
const blackSquareGrey = "radial-gradient(circle, #6f92e6 0%, #2f53ad 60%, #1d3880 100%)"

let greySquares = []

function removeGreySquares ()
{
    greySquares.forEach( ( $square ) => $square.css( "background", "" ) )
    greySquares = []
}

function greySquare ( square )
{
    const $square = $( "#myBoard .square-" + square )

    let background = whiteSquareGrey
    if ( $square.hasClass( "black-3c85d" ) )
    {
        background = blackSquareGrey
    }

    $square.css( "background", background )
    greySquares.push( $square )
}

function onMouseoverSquare ( square, piece )
{
    // get list of possible moves for this square
    const moves = game.moves( {
        square: square,
        verbose: true
    } )

    // exit if there are no moves available for this square
    if ( moves.length === 0 ) return

    // highlight the square they moused over
    greySquare( square )
    document.body.style.cursor = "grab";

    // highlight the possible squares for this piece
    for ( let i = 0; i < moves.length; i++ )
    {
        greySquare( moves[ i ].to )
    }
}

function onMouseoutSquare ( square, piece )
{
    removeGreySquares()
    document.body.style.cursor = "default";
}

function initializeBoard() {
    const config = getConfig(gameDat?.game?.board || "start", !isMultiplayer || gameDat?.white == id ? "white" : "black");
    board = Chessboard("myBoard", config);
    updateStatus();
}

// The board does not follow the size of its container by itself
window.addEventListener( "resize", () => board?.resize() )

function getConfig(position, orientation) {
    return {
        draggable: true,
        position: position,
        orientation: orientation,
        onDragStart: onDragStart,
        onDrop: onDrop,
        onSnapEnd: onSnapEnd,
        onMouseoutSquare: onMouseoutSquare,
        onMouseoverSquare: onMouseoverSquare,
    };
}

//Help Button and modal
const helpButton = document.getElementById( "help_btn" );
const modal = document.getElementById( "help-modal" );
const span = document.getElementsByClassName( "close" )[ 0 ];

helpButton.onclick = function ()
{
    modal.style.display = "block";
    setTimeout( () =>
    {
        modal.style.opacity = 1;
    }, 1 );
}

span.onclick = function ()
{
    modal.style.opacity = 0;
    setTimeout( () =>
    {
        modal.style.display = "none";
    }, 500 );
}

window.onclick = function ( event )
{
    if ( event.target == modal )
    {
        modal.style.opacity = 0;
        setTimeout( () =>
        {
            modal.style.display = "none";
        }, 500 );
    }
}

modeBtn.onclick = () =>
{
    // Index into the opposite page
    console.log
    const newUrl = isMultiplayer ? basePath : basePath + "multiplayer";
    window.location = newUrl;
};

document.getElementById('login_btn').onclick = function() {
    window.location.href = basePath + "auth/login"
}
