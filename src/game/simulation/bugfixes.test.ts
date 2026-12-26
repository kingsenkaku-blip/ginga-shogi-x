import { describe, expect, it } from "vitest";
import { ABILITY_DEFINITIONS } from "../content/abilityDefinitions";
import { PIECE_DEFINITIONS } from "../content/pieceDefinitions";
import { Ability } from "./Ability";
import { GameManager } from "./GameManager";
import type { Piece } from "./Piece";

const startPlayerAction = (game: GameManager): void => {
  game.startGameWithHero("uesugiKenshin");
  game.currentPlayer = "player";
  game.initiativeFirstPlayer = "player";
  game.beginTurn("player");
  const offer = game.abilityOffers[0];
  if (offer) game.chooseAbility(offer.id);
  game.currentPlayer = "player";
  game.phase = "action";
};

const clearBoard = (game: GameManager): void => {
  game.board.pieces.clear();
  game.board.terrain.clear();
};

const place = (game: GameManager, type: Piece["type"], owner: Piece["owner"], x: number, y: number): Piece => {
  const piece = game.board.addPiece(type, owner, { x, y });
  if (!piece) throw new Error(`failed to place ${type} at ${x},${y}`);
  return piece;
};

describe("bugfix stabilization", () => {
  it("drawOffers returns the available cards when the pool is smaller than the request", () => {
    const offers = Ability.drawOffers(40, 0);
    const implemented = Ability.getImplementedDefinitions();
    expect(offers).toHaveLength(implemented.length);
    expect(new Set(offers.map((offer) => offer.id)).size).toBe(offers.length);
  });

  it("god summon text matches the implemented base HP cost", () => {
    const descent = ABILITY_DEFINITIONS.find((definition) => definition.id === "god-descent");
    const forbidden = ABILITY_DEFINITIONS.find((definition) => definition.id === "forbidden-summon");
    expect(descent?.effect).toEqual({ type: "summon", pieceType: "god", selfBaseDamage: 55 });
    expect(forbidden?.effect).toEqual({ type: "summon", pieceType: "god", selfBaseDamage: 45 });
    expect(descent?.description).toContain("55");
    expect(descent?.description).toContain("80");
    expect(forbidden?.description).toContain("45");
    expect(PIECE_DEFINITIONS.god.summonCost).toContain("55");
    expect(PIECE_DEFINITIONS.god.summonCost).toContain("45");
  });

  it("performMove rejects a move that is not legal", () => {
    const game = new GameManager();
    startPlayerAction(game);
    const pawn = game.board.getPieces("player").find((piece) => piece.type === "pawn");
    if (!pawn) throw new Error("player pawn missing");
    const from = { ...pawn.position };
    game.selectPiece(pawn.id);
    game.performMove({ to: { x: 0, y: 0 }, kind: "move" });
    expect(game.board.getPiece(pawn.id)?.position).toEqual(from);
  });

  it("quantum backup restores a tier-2 mecha once when it is captured", () => {
    const game = new GameManager();
    startPlayerAction(game);
    clearBoard(game);
    place(game, "king", "player", 0, 10);
    place(game, "king", "ai", 0, 0);
    const rook = place(game, "rook", "player", 5, 8);
    const mecha = place(game, "hyperMecha", "ai", 5, 4);
    mecha.mechaTier = 2;
    mecha.maxHp = 8;
    mecha.hp = 3;
    mecha.mechUpgrades = ["quantumBackup"];
    mecha.mechUpgradeCooldown = 99;

    game.selectPiece(rook.id);
    game.performMove({ to: { x: 5, y: 5 }, kind: "capture", targetPieceId: mecha.id });

    const restored = game.board.getPiece(mecha.id);
    expect(restored).toBeDefined();
    expect(restored?.hp).toBe(restored?.maxHp);
    expect(restored?.hasMechUpgrade("quantumBackup")).toBe(false);

    game.phase = "action";
    game.currentPlayer = "player";
    game.selectPiece(rook.id);
    const restoredPiece = game.board.getPiece(mecha.id);
    if (!restoredPiece) throw new Error("mecha was not restored");
    const capture = game.getMoveOptions(rook.id).find((move) => move.targetPieceId === restoredPiece.id);
    if (!capture) throw new Error("rook cannot reach restored mecha");
    game.performMove(capture);
    expect(game.board.getPiece(mecha.id)).toBeUndefined();
  });

  it("demon castle ally attack deals power times hits to the enemy base", () => {
    const game = new GameManager();
    game.debugExecuteCommand("castle start");
    game.towerRun.demonAttackUnlocked = true;
    game.towerRun.demonAttackRank = 2;
    game.towerRun.demonAttackPower = 10;
    for (const piece of game.board.getPieces("ai")) {
      if (piece.type !== "king") game.board.removePiece(piece.id);
    }
    const before = game.bases.ai.hp;
    game.beginTurn("player");
    expect(before - game.bases.ai.hp).toBe(20);
  });

  it("warp does not move a 2x2 piece onto a footprint that is occupied", () => {
    const game = new GameManager();
    startPlayerAction(game);
    clearBoard(game);
    place(game, "king", "player", 0, 10);
    place(game, "king", "ai", 10, 0);
    const mecha = place(game, "hyperMecha", "player", 4, 6);
    mecha.mechaTier = 2;
    place(game, "pawn", "ai", 3, 3);

    const entry = game.board.addTerrain("warp", { x: 4, y: 5 }, "player");
    const exit = game.board.addTerrain("warp", { x: 2, y: 2 }, "player");
    if (!entry || !exit) throw new Error("failed to place warp pair");
    entry.pairedId = exit.id;
    exit.pairedId = entry.id;

    game.selectPiece(mecha.id);
    game.performMove({ to: { x: 4, y: 5 }, kind: "move" });

    expect(game.board.getPiece(mecha.id)?.position).toEqual({ x: 4, y: 5 });
  });
});
