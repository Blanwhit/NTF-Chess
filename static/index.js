import { updateAltruismScore } from "./altruism.js";
import { createBoard } from "./board.js";

let board = null
const game = new Chess()
let altruism_score = 0
let gameDat = {}
let socket = null
let roomName = ""
let playerName = ""
var id = 0
const $status = $( "#status" )
const $fen = $( "#fen" )
const $pgn = $( "#pgn" )
const modeBtn = document.getElementById( "mode_btn" );
const altruismLightning = document.getElementById( "lightning" )
// How far the lightning moves for each point, and how far it is from the middle when its outline
// meets the circle around a king, which wins the game. Both are in --u, so in hundredths of the screen.
const LIGHTNING_STEP = 3.6
const LIGHTNING_REACH = 28.3
const WINNING_SCORE = LIGHTNING_REACH / LIGHTNING_STEP
const gameOverSubheading = document.getElementById( "game-over-subheading" )
const darken_board = document.getElementById( "darken_board" )
// The site is not always served from the domain root (e.g. on GitHub Pages)
const basePath = new URL( "../", import.meta.url ).pathname
var isMultiplayer = window.location.href.includes( "/multiplayer" )


try
{
    if (isMultiplayer) { initializeMultiplayer() }
    else { initializeBoard(); }
}
catch ( err ) { console.log( err ) }

// Resolves to the name of the room, or to null when cancelled, like prompt() does
function askNames(message = "") {
    const dialog = document.getElementById("room-dialog");
    document.getElementById("room-message").textContent = message;
    const input = document.getElementById("room-name");
    const nameInput = document.getElementById("player-name");
    nameInput.value = localStorage.getItem("ntfchess_name") ?? NTFSession.get().username ?? "";
    document.getElementById("room-cancel").onclick = () => dialog.close("");
    // Enter goes on to the next field, as a blank room name means any room
    nameInput.onkeydown = (event) => {
        if (event.key !== "Enter" || input.value) return;
        event.preventDefault();
        input.focus();
    };
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
        dialog.onclose = () => {
            if (dialog.returnValue === "ok") {
                playerName = nameInput.value.trim();
                localStorage.setItem("ntfchess_name", playerName);
            }
            resolve(dialog.returnValue === "ok" ? input.value : null);
        };
    });
}

function initializeMultiplayer() {
    socket = io();
    socket.on("player_joined", (data) => {
        if (typeof data === "string" && data.startsWith("Game is already full")) joinRoom(data);
        else updateGame(data);
    });
    socket.on("joined_match", (data) => updateGame(data, true));
    socket.on("connect", () => socket.emit("message", { message: "I'm connected!" }));
    socket.on("game_update", (data) => updateGame(data, false, true));
    joinRoom();
}

async function joinRoom(message) {
    roomName = await askNames(message);
    // Finding the other player can take some seconds, so show the board in the meantime
    gameDat = {};
    showBoard();
    showPlayers();
    socket.emit("join_game", { room: roomName, name: playerName });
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
        // Moves have some luck in them, so the score comes from whoever made the move
        altruism_score = gameDat["game"]["score"] ?? altruism_score;
        game.load(fen); // first, as setting up the board also tells the others its position
        if (!update) { 
            initializeBoard();
            showPlayers();
        }
        board.position(fen);
        updateAltruismDisplay(altruism_score);
        window.dispatchEvent( new CustomEvent( "ntf:score", { detail: altruism_score } ) );
        $status.html(gameDat["game"]["status"]);
        $fen.html(board);
        showRemoteGameOver(gameDat["game"]["status"]);
    }
}

// The side of this player. There are no sides yet while waiting for an opponent.
function ownSide() {
    return !isMultiplayer || !gameDat?.white || gameDat.white === id ? "white" : "black";
}

// Puts the names of the players on their sides of the board
function showPlayers() {
    const { players, names = {}, white } = gameDat;
    const opponent = players?.find((player) => player !== id);
    const absent = players ? "Waiting for an opponent..." : "Connecting...";
    const own = names[id] || playerName;
    const show = (place, text, side) => {
        const plate = document.getElementById(place);
        const king = plate.querySelector("img");
        king.hidden = !white;
        if (white) {
            king.src = `${basePath}static/img/chesspieces/wikipedia/${side[0]}K.png`;
            king.alt = side === "white" ? "White:" : "Black:";
        }
        plate.querySelector("span").textContent = text;
        plate.hidden = false;
    };
    show("player-self", own ? `${own} (you)` : "You", ownSide());
    show("player-opponent", opponent ? names[opponent] || "Opponent" : absent, ownSide() === "white" ? "black" : "white");
}

// Shows the game over screen when the game was ended by the other player
function showRemoteGameOver(status) {
    if (game.game_over()) { getStatusMessage(altruism_score) }
    else if (status.includes("won by altruism")) {
        handleGameOver("a", status.includes("white won") ? "b" : "w", altruism_score)
    }
}

// only pick up pieces for the side to move, and none if the game is over
function canMove ( square, piece )
{
    return piece[ 0 ] === game.turn() && !game.game_over() && ( !isMultiplayer || Boolean( gameDat?.game ) )
}

// Plays the move and returns the new position, or null if the move is not possible
function onMove ( source, target )
{
    // see if the move is legal
    const move = game.move( {
        from: source,
        to: target,
        promotion: "q" // NOTE/TODO: always promote to a queen for simplicity, need to add other piece promotions
    } )

    // illegal move
    if ( move === null ) return null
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
            return null
        }
        // If not the player"s turn, redden the board
        //if (!isPlayerTurn) { reddenBoard(); }
    }

    showMoves( null )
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
    return game.fen()
}

function updateAltruismDisplay(altruism_score) 
{
    // Touches a king if the game is won, and leaves a gap that can be seen if it is only close
    const won = Math.abs(altruism_score) >= WINNING_SCORE;
    const distance = won ? LIGHTNING_REACH + 0.2 : Math.min(Math.abs(altruism_score) * LIGHTNING_STEP, LIGHTNING_REACH - 0.3);
    altruismLightning.style.transform = `translateX(calc(-50% - ${Math.sign(altruism_score) * distance} * min(1vh , 1vw)))`;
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
    else if ( Math.abs( altruism_score ) >= WINNING_SCORE )
    {
        console.log( 'test' )
        if ( altruism_score > 0 )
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
    if ( $pgn.length ) $pgn.html( game.pgn() ) // writing it out gets slower as the game goes on
    if ( isMultiplayer )
    {
        socket.emit( "make_move", { status: status, board: game.fen(), score: altruism_score }, roomName)
        console.log( status, game.pgn() )
    }
}

// Lit like stained glass
const whiteSquareGrey = "radial-gradient(circle, #e8f0ff 0%, #9db9f2 55%, #6f92dc 100%)"
const blackSquareGrey = "radial-gradient(circle, #6f92e6 0%, #2f53ad 60%, #1d3880 100%)"

let greySquares = []

function greySquare ( square )
{
    const element = document.querySelector( "#myBoard .square-" + square )
    element.style.background = element.classList.contains( "black-3c85d" ) ? blackSquareGrey : whiteSquareGrey
    greySquares.push( element )
}

// Highlights a square and the squares its piece can go to, instead of the previous ones
function showMoves ( square )
{
    greySquares.forEach( ( element ) =>
    {
        element.style.background = ""
        element.classList.remove( "movable" )
    } )
    greySquares = []
    if ( !square ) return

    const moves = game.moves( { square: square, verbose: true } )
    if ( moves.length === 0 ) return
    greySquare( square )
    greySquares[ 0 ].classList.add( "movable" )
    moves.forEach( ( move ) => greySquare( move.to ) )
}

function initializeBoard() {
    showBoard();
    updateStatus( altruism_score );
}

function showBoard() {
    board = createBoard(document.getElementById("myBoard"), {
        position: gameDat?.game?.board || "start",
        orientation: ownSide(),
        canMove,
        onMove,
        onActive: showMoves,
    });
}

// The board does not follow the size of its container by itself
window.addEventListener( "resize", () => board?.resize() )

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
