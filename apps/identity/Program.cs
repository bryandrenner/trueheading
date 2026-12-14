using B2cStarter.Identity;
using B2cStarter.Identity.ChangeEmail;
using B2cStarter.Identity.EmailProofs;
using B2cStarter.Identity.Oidc;
using B2cStarter.Identity.SignIn;
using B2cStarter.ServiceDefaults;
using B2cStarter.SpaHosting;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.AddIdentityStore();
builder.AddOidcServer();
builder.AddOidcClientRegistration();
builder.AddEmailProofs();
builder.AddEmailSignIn();
builder.AddEmailChange();
builder.AddSpaHosting();

var app = builder.Build();
app.UseServiceDefaults();

// OpenIddict's server handles its own endpoints, such as discovery and the token
// endpoint, as an authentication handler, so this comes before them.
app.UseAuthentication();

// After routing, which `WebApplication` adds first, so that it knows each endpoint's
// policy.
app.UseRateLimiter();

app.MapOidcEndpoints();
app.MapEmailSignIn();
app.MapEmailChange();

// The sign-in UI, at every path that the identity host doesn't serve itself, such as
// `/sign-in`.
app.MapSpa();

app.Run();
