package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Task board routes (plan 2026-10-21-dot2-phan-b, T5). Every write answers with the whole new
// usecase.BoardView so a screen replaces its state in one step.

func (h *Handler) registerBoards(api fiber.Router, requireIdentity, read, board fiber.Handler) {
	b := "/contracts/:id/board"
	api.Get(b, requireIdentity, read, h.getBoard)
	api.Post(b, requireIdentity, board, h.createBoard)
	api.Put(b+"/labels", requireIdentity, board, h.setBoardLabels)
	api.Post(b+"/columns", requireIdentity, board, h.addColumn)
	api.Put(b+"/columns/:col", requireIdentity, board, h.renameColumn)
	api.Post(b+"/columns/:col/move", requireIdentity, board, h.moveColumn)
	api.Post(b+"/columns/:col/done", requireIdentity, board, h.markColumnDone)
	api.Delete(b+"/columns/:col", requireIdentity, board, h.deleteColumn)
	api.Post(b+"/cards", requireIdentity, board, h.addCard)
	api.Put(b+"/cards/:card", requireIdentity, board, h.updateCard)
	api.Post(b+"/cards/:card/move", requireIdentity, board, h.moveCard)
	api.Post(b+"/cards/:card/archive", requireIdentity, board, h.archiveCard)
	api.Post(b+"/cards/:card/restore", requireIdentity, board, h.restoreCard)
}

// withBoardPart resolves the caller, the :id contract and the path parameter param as a second id,
// then runs fn.
func withBoardPart(c *fiber.Ctx, param string, fn func(v usecase.Viewer, id, part uuid.UUID) error) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		part, ok := paramID(c, param)
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "not found")
		}
		return fn(v, id, part)
	})
}

// boardReply answers a board write: the new view, or the failure.
func boardReply(c *fiber.Ctx, op string, v *usecase.BoardView, err error) error {
	if err != nil {
		return fail(c, op, err)
	}
	return OK(c, v)
}

func (h *Handler) getBoard(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		bv, err := h.Boards.Get(c.Context(), &v, id)
		return boardReply(c, "get board", bv, err)
	})
}

func (h *Handler) createBoard(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			Template string `json:"template"`
			Lang     string `json:"lang"`
		}
		if !parsed(c, &req) {
			return nil
		}
		bv, err := h.Boards.Create(c.Context(), v, id, req.Template, req.Lang)
		if err != nil {
			return fail(c, "create board", err)
		}
		return Created(c, bv)
	})
}

func (h *Handler) setBoardLabels(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		names := map[string]string{}
		if !parsed(c, &names) {
			return nil
		}
		bv, err := h.Boards.SetLabels(c.Context(), v, id, names)
		return boardReply(c, "board labels", bv, err)
	})
}

type nameRequest struct {
	Name string `json:"name"`
}

type positionRequest struct {
	Position int `json:"position"`
}

func (h *Handler) addColumn(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req nameRequest
		if !parsed(c, &req) {
			return nil
		}
		bv, err := h.Boards.AddColumn(c.Context(), v, id, req.Name)
		return boardReply(c, "add column", bv, err)
	})
}

func (h *Handler) renameColumn(c *fiber.Ctx) error {
	return withBoardPart(c, "col", func(v usecase.Viewer, id, col uuid.UUID) error {
		var req nameRequest
		if !parsed(c, &req) {
			return nil
		}
		bv, err := h.Boards.RenameColumn(c.Context(), v, id, col, req.Name)
		return boardReply(c, "rename column", bv, err)
	})
}

func (h *Handler) moveColumn(c *fiber.Ctx) error {
	return withBoardPart(c, "col", func(v usecase.Viewer, id, col uuid.UUID) error {
		var req positionRequest
		if !parsed(c, &req) {
			return nil
		}
		bv, err := h.Boards.MoveColumn(c.Context(), v, id, col, req.Position)
		return boardReply(c, "move column", bv, err)
	})
}

func (h *Handler) markColumnDone(c *fiber.Ctx) error {
	return withBoardPart(c, "col", func(v usecase.Viewer, id, col uuid.UUID) error {
		bv, err := h.Boards.MarkDone(c.Context(), v, id, col)
		return boardReply(c, "mark column done", bv, err)
	})
}

func (h *Handler) deleteColumn(c *fiber.Ctx) error {
	return withBoardPart(c, "col", func(v usecase.Viewer, id, col uuid.UUID) error {
		bv, err := h.Boards.DeleteColumn(c.Context(), v, id, col)
		return boardReply(c, "delete column", bv, err)
	})
}

// columnID reads a column id out of a JSON body, answering 400 when it is not one.
func columnID(c *fiber.Ctx, raw string) (uuid.UUID, bool) {
	id, err := uuid.Parse(raw)
	if err != nil {
		_ = FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
			fiber.Map{"fields": map[string]string{"column_id": "must be a column id"}})
		return uuid.Nil, false
	}
	return id, true
}

func (h *Handler) addCard(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			ColumnID string `json:"column_id"`
			Title    string `json:"title"`
		}
		if !parsed(c, &req) {
			return nil
		}
		col, ok := columnID(c, req.ColumnID)
		if !ok {
			return nil
		}
		bv, err := h.Boards.AddCard(c.Context(), v, id, col, req.Title)
		return boardReply(c, "add card", bv, err)
	})
}

func (h *Handler) updateCard(c *fiber.Ctx) error {
	return withBoardPart(c, "card", func(v usecase.Viewer, id, card uuid.UUID) error {
		var req usecase.CardInput
		if !parsed(c, &req) {
			return nil
		}
		bv, err := h.Boards.UpdateCard(c.Context(), v, id, card, req)
		return boardReply(c, "update card", bv, err)
	})
}

func (h *Handler) moveCard(c *fiber.Ctx) error {
	return withBoardPart(c, "card", func(v usecase.Viewer, id, card uuid.UUID) error {
		var req struct {
			ColumnID string `json:"column_id"`
			Position int    `json:"position"`
		}
		if !parsed(c, &req) {
			return nil
		}
		col, ok := columnID(c, req.ColumnID)
		if !ok {
			return nil
		}
		bv, err := h.Boards.MoveCard(c.Context(), v, id, card, col, req.Position)
		return boardReply(c, "move card", bv, err)
	})
}

func (h *Handler) archiveCard(c *fiber.Ctx) error {
	return withBoardPart(c, "card", func(v usecase.Viewer, id, card uuid.UUID) error {
		bv, err := h.Boards.ArchiveCard(c.Context(), v, id, card)
		return boardReply(c, "archive card", bv, err)
	})
}

func (h *Handler) restoreCard(c *fiber.Ctx) error {
	return withBoardPart(c, "card", func(v usecase.Viewer, id, card uuid.UUID) error {
		bv, err := h.Boards.RestoreCard(c.Context(), v, id, card)
		return boardReply(c, "restore card", bv, err)
	})
}
