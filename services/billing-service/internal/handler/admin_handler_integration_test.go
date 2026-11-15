package handler

import (
	"testing"

	"github.com/google/uuid"
)

func TestAdminPlans_AdminReads_OnlySuperAdminWrites(t *testing.T) {
	app, _ := newTestApp(t, nil)
	admin, super := signedRoles(uuid.NewString(), "ADMIN"), signedRoles(uuid.NewString(), "ADMIN,SUPER_ADMIN")
	st, env := call(t, app, "/api/v1/billing/admin/plans", admin)
	if plans, _ := data(env)["plans"].([]any); st != 200 || len(plans) != 3 {
		t.Fatalf("plans: status %d env %v", st, env)
	}
	body := `{"price_vnd":0,"intro_price_vnd":null,"project_limit":3,"period_credits":50,"reason":"giữ nguyên"}`
	if st, env := send(t, app, "PUT", "/api/v1/billing/admin/plans/free", body, admin); st != 403 || errCode(env) != "FORBIDDEN" {
		t.Fatalf("admin PUT: status %d env %v", st, env)
	}
	if st, env := send(t, app, "PUT", "/api/v1/billing/admin/plans/free", body, super); st != 200 || data(env)["republished"] != float64(0) {
		t.Fatalf("super PUT: status %d env %v", st, env)
	}
	if st, _ := send(t, app, "PUT", "/api/v1/billing/admin/plans/free", `{"price_vnd":5,"project_limit":3,"period_credits":50,"reason":"x"}`, super); st != 400 {
		t.Fatalf("free with a price: status %d", st)
	}
	ai := `{"short_cost":10,"long_cost":15,"long_threshold_chars":1000,"max_input_chars":8000,"enabled":true,"reason":"giữ nguyên"}`
	if st, _ := send(t, app, "PUT", "/api/v1/billing/admin/ai-actions/job_brief_optimize", ai, admin); st != 403 {
		t.Fatalf("admin AI PUT: status %d", st)
	}
	if st, env := send(t, app, "PUT", "/api/v1/billing/admin/ai-actions/job_brief_optimize", ai, super); st != 200 {
		t.Fatalf("super AI PUT: status %d env %v", st, env)
	}
	if st, _ := send(t, app, "PUT", "/api/v1/billing/admin/ai-actions/nope", ai, super); st != 404 {
		t.Fatalf("unknown action: status %d", st)
	}
}

func TestAdminGrant_ThenAccountShowsPlan_AndRefusals(t *testing.T) {
	app, _ := newTestApp(t, nil)
	adminID := uuid.NewString()
	admin, user := signedRoles(adminID, "ADMIN"), uuid.NewString()
	if st, _ := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+user+"/grant", `{"plan":"plus","days":30,"reason":"x"}`,
		signed(uuid.NewString())); st != 403 {
		t.Fatalf("non-admin grant: status %d", st)
	}
	st, env := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+user+"/grant", `{"plan":"plus","days":30,"reason":"bù sự cố"}`, admin)
	if st != 200 || data(env)["plan"] != "plus" {
		t.Fatalf("grant: status %d env %v", st, env)
	}
	st, env = call(t, app, "/api/v1/billing/admin/accounts/"+user, admin)
	sub, _ := data(env)["subscription"].(map[string]any)
	if st != 200 || sub["rail"] != "manual" || sub["renew"] != false {
		t.Fatalf("account: status %d env %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+user+"/grant", `{"plan":"pro","days":30,"reason":"x"}`, admin); st != 409 || errCode(env) != "PLAN_CONFLICT" {
		t.Fatalf("other plan: status %d env %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+adminID+"/credits", `{"amount":5,"reason":"x"}`, admin); st != 400 || errCode(env) != "CANNOT_ACT_ON_SELF" {
		t.Fatalf("self: status %d env %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+user+"/credits", `{"amount":-100000,"reason":"x"}`, admin); st != 400 {
		t.Fatalf("too big: status %d env %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+user+"/credits", `{"amount":-9999,"reason":"x"}`, admin); st != 409 || errCode(env) != "INSUFFICIENT_CREDITS" {
		t.Fatalf("over balance: status %d env %v", st, env)
	}
	st, env = send(t, app, "POST", "/api/v1/billing/admin/accounts/"+user+"/credits", `{"amount":20,"reason":"bù"}`, admin)
	if w, _ := data(env)["wallet"].(map[string]any); st != 200 || w["balance"] != float64(320) {
		t.Fatalf("credits: status %d env %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/admin/accounts/"+uuid.NewString()+"/renew-off", `{"reason":"x"}`, admin); st != 409 || errCode(env) != "NO_LIVE_PLAN" {
		t.Fatalf("renew-off free: status %d env %v", st, env)
	}
	if st, _ := call(t, app, "/api/v1/billing/admin/accounts/not-a-uuid", admin); st != 400 {
		t.Fatalf("bad id: status %d", st)
	}
}
