// Contains singleplayer altruism score logic

// Multiplies the points by a random number between 0.75 and 1.25, unless another one is given.
// This adjusts for realistic altruism sometimes being less or more effective than planned
export function updateAltruismScore ( move, game, altruism_score, luck = 0.75 + Math.random() / 2 )
{
    var new_score = 0 // The score that gets added to the altruism bar

    // Adds altruism points to the player who just made their turn
    // Positive altruism is better for white, negative altruism is better for black
    function addAltruismPoints ( points )
    {
        if ( game.turn() == "b" )
        {
            new_score += points
        }
        else
        {
            new_score -= points
        }
    }

    // Giving a check harms your opponent and removes 0.1 altruism points from you as a result
    if ( game.in_check() )
    {
        addAltruismPoints( -0.1 )
    }


    // Promotions give 6 altruism points, so a passed pawn can win the game for whoever is ahead
    if ( move.flags.includes( "p" ) )
    {
        // Big bonus for promoting to a queen
        addAltruismPoints( 6 )
    }

    // Capturing an opponent"s piece gives your opponent altruism points. Pawns and minor pieces are cheap, as
    // refusing every capture is the best strategy otherwise. A queen and castling together must stay below the
    // winning score (see index.js), or giving her up in the opening and then castling wins the game.
    if ( move.flags.includes( "c" ) )
    {
        switch ( move.captured )
        {
            case "q":
                addAltruismPoints( -4 );
                break;
            case "r":
                addAltruismPoints( -2 );
                break;
            case "n":
                addAltruismPoints( -1 );
                break
            case "b":
                addAltruismPoints( -1 );
                break;
            case "p":
                addAltruismPoints( -0.25 );
        }
    }

    // Taking a pawn en passant is a joy for both players, and gives 2 altruism points
    if ( move.flags.includes( "e" ) )
    {
        addAltruismPoints( 2 );
    }

    // Castling short gives 2 altruism points, as the king is safer there
    if ( move.flags.includes( "k" ) )
    {
        addAltruismPoints( 2 );
    }

    // Castling long gives 1.5 altruism points
    if ( move.flags.includes( "q" ) )
    {
        addAltruismPoints( 1.5 )
    }


    new_score = new_score * luck

    // Return new altruism bar score
    return ( altruism_score + new_score )
}