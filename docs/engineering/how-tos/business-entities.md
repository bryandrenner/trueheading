# Add a business entity

How to add a business entity, such as an order or a project, or a child of one, such as an order's lines, so that it gets tenancy, validation, concurrency, paging, drafts, the trash, demo data, and tests right the first time. BusinessItem is the example of an entity, and Subitem the example of a child, which belongs to one business item. Copy them a layer at a time, in the order below, and leave out what your entity doesn't need, such as drafts or the trash.

Each layer links the files to copy, the conventions behind them, and the test that fails if you miss something. Take care with what's marked **Unchecked**: nothing fails if you forget it. Each layer's **Child** list says what a child adds. The code's comments say why each piece is as it is, so read the file you copy, rather than only its shape.

Run `nx test` and `nx typecheck` on each project as you change it, and `mise verify` before each commit, since only it runs the analyzers, the formatting check, and `ui`'s type check. Run `CI=true mise verify` before you push.

## Decide first

Settle these before you write code, since the first rows make some of them hard to change (see [One-Way Doors](../engineering-principles.md#one-way-doors)):

- **Its name,** in the domain's language. It names the class, the table, the path, the scopes, and the SPA's folder, such as `Shipment`, `shipments`, `/shipments`, `shipments:read`, and `src/shipments/`.
- **Its fields,** and which are required of a finished entity.
- **What's unique, and among what.** A business item's canonical ID and rank are unique among its team's finished items outside the trash. A subitem's canonical ID and month are unique among its business item's.
- **What its list sorts and filters by.** Each sort needs an index, and BusinessItem's list, with its sorts, filters, and columns, is the fullest to copy. A subitem's list has one order, and no filters.
- **Whether it has drafts,** which may leave out every field, and hold nothing unique.
- **Whether it has a trash,** which it does if users may delete it by mistake (see [API operations](../conventions.md#api-operations)).
- **Whether it's a child,** and of what. A child is in its parent's team, is deleted with it, and can't be changed while its parent is in the trash.
- **Its scopes,** and the lowest role that's granted each.

## The domain type

In [libs/database/](../../../libs/database):

1. Add the entity, as [BusinessItem.cs](../../../libs/database/BusinessItem.cs) is. It implements `ITeamOwned`, records who wrote it, when, and on what device, through a `…Write` record, and counts its `Version`. With a trash, it has `Trash` and `Restore`, and, with drafts too, `RestoreAsDraft`.
1. Add the rules that its values obey, as [BusinessItemContent.cs](../../../libs/database/BusinessItemContent.cs) has them: a `…Fields` record of what a request holds, named by the fields that errors name, a `…ErrorCodes` class, and `TryParse`, which gives each field's error. A draft skips the required-field rules. The API and the DB seeder both parse through it.
1. Test both, as [BusinessItemTests.cs](../../../libs/database-tests/BusinessItemTests.cs) and [BusinessItemContentTests.cs](../../../libs/database-tests/BusinessItemContentTests.cs) do, with `nx test database-tests`.

**Child:** [Subitem.cs](../../../libs/database/Subitem.cs) has its parent's ID, and its `Create` takes the parent, rather than its ID, so that the child takes its team from it, and so that a parent in the trash is refused.

See [Database and tenancy](../conventions.md#database-and-tenancy).

## The table and its migration

1. Beside the entity, add the class that maps it, as [BusinessItemConfiguration.cs](../../../libs/database/BusinessItemConfiguration.cs) does:
   - A check constraint, `ck_…_complete`, that a finished entity has each required field.
   - A partial unique index for each unique field, filtered with `NOT is_draft AND deleted_at IS NULL`, so that drafts and the trash hold nothing unique. Name each in a `…Indexes` class, such as `BusinessItemIndexes`, so that a save refused by one says which field was taken. A canonical ID uses `ProductDbContext.CaseInsensitiveCollation`, so that its index ignores case.
   - `Version` as EF's concurrency token, so that two saves at once can't both win.
   - An index for each field that the list sorts by, ending in `Id`, which breaks ties, and one each for the drafts, by `UpdatedAt`, and the trash, by `DeletedAt`. **Unchecked:** a list without its index still works, slowly.
   - Name only the table, and an index that code refers to by name, since a convention names the rest.
   - Copy the mapping as it is now, rather than the migrations that built it, which later ones added to, such as [IndexBusinessItemCreatedAt](../../../libs/database/Migrations/20261216055819_IndexBusinessItemCreatedAt.cs).
1. Add its `DbSet` to [ProductDbContext.cs](../../../libs/database/ProductDbContext.cs), which finds the mapping, and adds the team filter to a team-owned entity.
1. [Add a database migration](local-development.md#add-a-database-migration). Name it for what it adds, such as `AddShipments`, even when it adds a child's table too. EF writes the migration, its `.Designer.cs`, and the model snapshot, which you commit together. It writes all of the migration but the row-level security policy, which you add at the end of `Up`, and drop in `Down`, as [AddBusinessItems](../../../libs/database/Migrations/20261117155933_AddBusinessItems.cs) does.

**Child:** [SubitemConfiguration.cs](../../../libs/database/SubitemConfiguration.cs) adds:

- A composite foreign key, from `(team_id, business_item_id)` to the parent's `(team_id, id)`, so that a child can't be in another team than its parent's, whatever writes it. EF adds the parent's alternate key, `ak_business_items_team_id_id`, to the migration, as in [AddSubitems](../../../libs/database/Migrations/20261215153436_AddSubitems.cs).
- `OnDelete(DeleteBehavior.Cascade)` on that key, so that deleting the parent's row, such as when the worker purges the trash, deletes its children.
- Its unique indexes, and its drafts' and trash's, start with the parent's ID, rather than the team's, since a child's values are unique among its parent's.

What checks it:

- [TenancyTests.cs](../../../libs/database-tests/TenancyTests.cs) checks that the entity is team-owned, with the filter and a non-null `team_id`.
- [ProductDbContextTests.cs](../../../libs/database-tests/ProductDbContextTests.cs) checks the names of its table, columns, keys, and indexes, and that the model has its migration.
- [TeamIsolationTests.cs](../../../apps/api-database-tests/TeamIsolationTests.cs) checks that its table has row-level security and a policy. **Unchecked:** that the policy admits only the team's rows. Add a test of that, as `RowLevelSecurity_WithTheFiltersOff_AdmitsOnlyTheTeamsSubitems` is.

## The operations

1. Add its read and write scopes to `ProductScopes`, in [Scope.cs](../../../apps/api/Access/Scope.cs), each with the lowest role that's granted it.
1. Add a folder beside [apps/api/BusinessItems/](../../../apps/api/BusinessItems), with:
   - [The contract](../../../apps/api/BusinessItems/BusinessItemContract.cs): the request, the update request, whose `ToFields` keeps a finished entity's canonical ID, the response, and the page.
   - [The endpoints](../../../apps/api/BusinessItems/BusinessItemEndpoints.cs): create, get, update with `If-Match`, delete to the trash, restore, with `asDraft`, and list. Each that answers with the entity sets its `ETag`, and each that changes it checks `If-Match`, through `EntityVersions`.
   - [The list's query](../../../apps/api/BusinessItems/BusinessItemListQuery.cs) and [its sort fields](../../../apps/api/BusinessItems/BusinessItemSort.cs), whose filters find an entity by what users choose, such as its canonical ID, and leave out drafts and the trash unless asked for them.
   - [The uniqueness check](../../../apps/api/BusinessItems/BusinessItemUniqueness.cs), which names each taken field before saving, and, through the index's name, after a save that lost a race.
1. Use what every entity shares as it is, rather than copying it: [Paging/](../../../apps/api/Paging), [EntityVersions.cs](../../../apps/api/EntityVersions.cs), [DeviceLabels.cs](../../../apps/api/DeviceLabels.cs), and `FieldProblems` and `CodedProblems`, from [libs/service-defaults](../../../libs/service-defaults).
1. Map the endpoints in [Program.cs](../../../apps/api/Program.cs), in a route group like `MapBusinessItems`'s, which puts them in the `public` document, and requires a joined caller.
1. Give each log message in the folder an `EventId` from the next unused hundred of the API's range (see [Logs and traces](../conventions.md#logs-and-traces)), after the highest that `git grep -hoE 'EventId = 1[0-9]{3}' apps/api | sort | tail -1` finds. **Unchecked.**

**Child:** [SubitemEndpoints.cs](../../../apps/api/Subitems/SubitemEndpoints.cs):

- Its path is under its parent's, `/business-items/{businessItemId}/subitems`, so its list needs no filter by parent.
- Each write reads the parent `FOR SHARE` first, in `LockBusinessItemAsync`, so that trashing the parent at the same time waits for the write.
- It answers `404` when the parent isn't there, and a `409` problem whose `code` is `businessItemInTrash` when it's in the trash, in `IsRefusedUnder`.

What checks it: [EndpointConventionsTests.cs](../../../apps/api-tests/EndpointConventionsTests.cs) checks each operation's access, scope, document, name, and path. See [API operations](../conventions.md#api-operations) for what it doesn't check.

## The OpenAPI document and `api-client`

Regenerate and commit the OpenAPI documents and the TypeScript clients, as [Change the API's contract](local-development.md#change-the-apis-contract) describes. `CI=true mise verify` checks that they're current.

## The web client's pages

In [apps/web-client-spa/src/](../../../apps/web-client-spa/src):

1. Add a folder beside [business-items/](../../../apps/web-client-spa/src/business-items), for the entity's modules and pages. Copy its modules, renaming each for your entity. Rename by the whole name, such as `businessItem`, `BusinessItem`, and `business-item`, rather than by `item`, which the shared modules, and many local names, use too:
   - [business-item.ts](../../../apps/web-client-spa/src/business-items/business-item.ts), the entity's type, from `api-client`.
   - [business-item-queries.ts](../../../apps/web-client-spa/src/business-items/business-item-queries.ts), [business-item-mutations.ts](../../../apps/web-client-spa/src/business-items/business-item-mutations.ts), and [business-item-form.ts](../../../apps/web-client-spa/src/business-items/business-item-form.ts).
   - [business-item-problem.ts](../../../apps/web-client-spa/src/business-items/business-item-problem.ts), which words the refusals that are the entity's own, such as a conflict, and [business-item-messages.ts](../../../apps/web-client-spa/src/business-items/business-item-messages.ts), which holds the text that several modules share.
   - [business-item-address.ts](../../../apps/web-client-spa/src/business-items/business-item-address.ts), and the pages, editor, and form view.

   Import what every entity shares, rather than copying it: [item-heading-row.tsx](../../../apps/web-client-spa/src/item-heading-row.tsx), [tables/](../../../apps/web-client-spa/src/tables), [api-form.tsx](../../../apps/web-client-spa/src/api-form.tsx), [unsaved-edits-guard.tsx](../../../apps/web-client-spa/src/unsaved-edits-guard.tsx), [router-links.ts](../../../apps/web-client-spa/src/router-links.ts), [api/](../../../apps/web-client-spa/src/api), and `itemLoaderStaleTime`, from business-item-queries.ts, as subitem-queries.ts does.

   BusinessItem's list has filters, and keeps its sort and filters in the URL, and for the tab, so that its back links return to it as it was left. A list without them leaves out [business-item-list.ts](../../../apps/web-client-spa/src/business-items/business-item-list.ts), [business-item-filters.tsx](../../../apps/web-client-spa/src/business-items/business-item-filters.tsx), and [last-business-item-list-search.ts](../../../apps/web-client-spa/src/business-items/last-business-item-list-search.ts), and lists as [subitem-list.tsx](../../../apps/web-client-spa/src/subitems/subitem-list.tsx) does.

   **Unchecked:** the names of BusinessItem's fields that nothing types, such as the `select` keys of the restore conflict's message, in business-item-problem.ts, and the fields in comments and descriptions. Search the folder for each of BusinessItem's fields once you're done.

1. Copy the routes in [routes/](../../../apps/web-client-spa/src/routes) named `_signed-in.business-items*`, other than the subitems'. The entity's page is at its canonical ID, such as `/shipments/$canonicalId`. Each other page is under the `~` control root, which no canonical ID can be: `~/new`, `~/drafts`, `~/drafts/$id`, `~/trash`, and `~/trash/$id`.
1. Each of the entity's three addresses, its canonical ID's, `~/drafts/$id`, and `~/trash/$id`, is a parent route, which loads the entity once, and gives the pages under it what it found, through a context, as [an item's route](../../../apps/web-client-spa/src/routes/_signed-in.business-items.$canonicalId.tsx) and [business-item-at-address.ts](../../../apps/web-client-spa/src/business-items/business-item-at-address.ts) do. **Unchecked:** that each route's `loader` waits for `hasJoined`.
1. The trash restores each entity from its row, with **Restore as a draft** when it's refused, as [business-item-trash-page.tsx](../../../apps/web-client-spa/src/business-items/business-item-trash-page.tsx) does.
1. Add its link to the navigation, in [web-client-shell.tsx](../../../apps/web-client-spa/src/shell/web-client-shell.tsx), with an icon named for it in `ui`'s [icons.tsx](../../../libs/ui/src/components/icons.tsx), as `BusinessItemsIcon` is, and in its [story](../../../libs/ui/src/components/icons.stories.tsx). **Unchecked:** the link. A component test of it sets a wide viewport, such as with `page.viewport(1280, 800)`, since the navigation is collapsed at a phone's.

`typecheck` regenerates the route tree, `src/routeTree.gen.ts`, which you commit with the change.

**Child:** a child's pages are under each of its parent's three addresses, so each child route is there three times, such as `_signed-in.business-items.$canonicalId.subitems.~.drafts.index.tsx`, `_signed-in.business-items.~.drafts.$id.subitems.~.drafts.index.tsx`, and `_signed-in.business-items.~.trash.$id.subitems.~.drafts.index.tsx`. Each reads its parent from the parent's context, with `useBusinessItemAtAddress`. [subitem-address.ts](../../../apps/web-client-spa/src/subitems/subitem-address.ts) builds a child's paths from whichever address its parent is at. A child can't be added under a parent in the trash, so that route has no `~/new`. Its mutations take the parent, and [subitem-mutations.ts](../../../apps/web-client-spa/src/subitems/subitem-mutations.ts) forgets the parent when a write is refused because it's in the trash.

See [SPAs](../conventions.md#spas).

## The demo data

Add it to [DemoDataSet.cs](../../../apps/db-seeder/DataSets/DemoDataSet.cs), with enough to show what the entity can do: finished records, drafts, including one that shares a finished record's canonical ID, and records in the trash, including one whose unique value a finished record has now. Each record has a fixed ID, from `DemoUser`'s next unused hundred, as `ItemId` and `SubitemId` take theirs, and is written with `UpsertAsync`, so that seeding again changes nothing. Parse each through the entity's `…Content`, as `CreateItem` does, so that the demo data obeys the same rules as the API.

What checks it: [DemoDataSetTests.cs](../../../apps/db-seeder-database-tests/DemoDataSetTests.cs) checks that each of the product's tables has some, and that seeding again writes nothing. **Unchecked:** a test of what's seeded for each demo user, as `Seeding_GivesEachDemoUserBusinessItems_InTheirTeam_WrittenByThem` is.

If the [demo walkthrough](../../../CONTRIBUTING.md#demo-walkthrough) should show the entity, add a step there.

## The tests at each level

Copy the tests of the layer you copied. [Tests](../conventions.md#tests) says where each kind lives, and [Run one test](checks-and-tests.md#run-one-test) how to run one file or test on its own, such as `nx e2e-test web-client-e2e -- shipments.test.ts`. The end-to-end tests start the AppHost themselves, as [Run the cross-host and end-to-end tests](checks-and-tests.md#run-the-cross-host-and-end-to-end-tests) says.

| Level | BusinessItem's | Subitem's | Nx target |
| --- | --- | --- | --- |
| The domain type | [BusinessItemTests.cs](../../../libs/database-tests/BusinessItemTests.cs), [BusinessItemContentTests.cs](../../../libs/database-tests/BusinessItemContentTests.cs) | [SubitemTests.cs](../../../libs/database-tests/SubitemTests.cs), [SubitemContentTests.cs](../../../libs/database-tests/SubitemContentTests.cs) | `nx test database-tests` |
| The list's query, without a database | [BusinessItemListQueryTests.cs](../../../apps/api-tests/BusinessItemListQueryTests.cs), [BusinessItemCursorTests.cs](../../../apps/api-tests/BusinessItemCursorTests.cs) | [SubitemListQueryTests.cs](../../../apps/api-tests/SubitemListQueryTests.cs) | `nx test api-tests` |
| The operations, against a database | [BusinessItemsTests.cs](../../../apps/api-database-tests/BusinessItemsTests.cs), [BusinessItemListTests.cs](../../../apps/api-database-tests/BusinessItemListTests.cs), [BusinessItemUpdateTests.cs](../../../apps/api-database-tests/BusinessItemUpdateTests.cs), [BusinessItemTrashTests.cs](../../../apps/api-database-tests/BusinessItemTrashTests.cs) | [SubitemsTests.cs](../../../apps/api-database-tests/SubitemsTests.cs), [SubitemListTests.cs](../../../apps/api-database-tests/SubitemListTests.cs), [SubitemUpdateTests.cs](../../../apps/api-database-tests/SubitemUpdateTests.cs), [SubitemDraftsTests.cs](../../../apps/api-database-tests/SubitemDraftsTests.cs), [SubitemTrashTests.cs](../../../apps/api-database-tests/SubitemTrashTests.cs), [SubitemsOfATrashedBusinessItemTests.cs](../../../apps/api-database-tests/SubitemsOfATrashedBusinessItemTests.cs) | `nx database-test api-database-tests` |
| Tenancy | [TeamIsolationTests.cs](../../../apps/api-database-tests/TeamIsolationTests.cs) | The same | `nx database-test api-database-tests` |
| The SPA's modules and pages | [business-item-form.test.ts](../../../apps/web-client-spa/test/business-item-form.test.ts), [business-items-page.test.tsx](../../../apps/web-client-spa/test/business-items-page.test.tsx), [edit-business-item.test.tsx](../../../apps/web-client-spa/test/edit-business-item.test.tsx), [business-item-drafts.test.tsx](../../../apps/web-client-spa/test/business-item-drafts.test.tsx), [trash-business-item.test.tsx](../../../apps/web-client-spa/test/trash-business-item.test.tsx), and the others named for it in [test/](../../../apps/web-client-spa/test) | [subitem-form.test.ts](../../../apps/web-client-spa/test/subitem-form.test.ts), [subitems.test.tsx](../../../apps/web-client-spa/test/subitems.test.tsx), [edit-subitem.test.tsx](../../../apps/web-client-spa/test/edit-subitem.test.tsx), [subitem-drafts.test.tsx](../../../apps/web-client-spa/test/subitem-drafts.test.tsx), [trash-subitem.test.tsx](../../../apps/web-client-spa/test/trash-subitem.test.tsx) | `nx component-test web-client-spa` |
| The demo data | [DemoDataSetTests.cs](../../../apps/db-seeder-database-tests/DemoDataSetTests.cs) | The same | `nx database-test db-seeder-database-tests` |
| What users can do, end to end | [business-items.test.ts](../../../apps/web-client-e2e/src/business-items.test.ts) | Its `adding a subitem` test | `nx e2e-test web-client-e2e` |

The SPA's tests stand in for the API with [stub-api.ts](../../../apps/web-client-spa/test/support/stub-api.ts). Add a fixture of the entity there, and the helpers that answer its list and its page, as `ITEM`, `businessItems`, and `businessItemPage` are. **Unchecked:** the end-to-end journey. Give the entity one of its own, as [business-items.test.ts](../../../apps/web-client-e2e/src/business-items.test.ts) is, signing in as an email that no other test uses.

Run `CI=true mise verify` before you push, since the database, component, and end-to-end tests run only there.

## What the two entities repeat

BusinessItem and Subitem repeat each other at every layer, since two entities are too few to tell which abstraction would fit (see [DRY with the Rule of Three](../engineering-principles.md#dry-with-the-rule-of-three)). When you add the third, copy these too, then take what all three share into one place, in a change of its own, before or after yours. Each is listed by BusinessItem's name; Subitem's is the same with its own.

The domain type, the table, and the migration:

- `BusinessItem` and `Subitem`: `DeviceMaxLength`, the `Created…` and `Updated…` properties, `Version`, `DeletedAt` and `IsInTrash`, `Trash`, `Restore`, `RestoreAsDraft`, and `Record`, and `Update`'s guards against a finished entity's canonical ID changing, and against changing one in the trash.
- `BusinessItemWrite` and `SubitemWrite`, and `BusinessItemIndexes` and `SubitemIndexes`.
- `BusinessItemContent` and `SubitemContent`: the `…Fields` record's canonical ID, name, and draft fields, `…ErrorCodes.Taken` and `Unchangeable`, `CanonicalIdMaxLength` and `NameMaxLength`, and `TryParse`'s shape, with `ParseCanonicalId`, `ParseName`, `Required`, `Invalid`, and `CanonicalIdPattern`.
- `BusinessItemConfiguration` and `SubitemConfiguration`: the canonical ID's length and collation, `Version` as the concurrency token, the device columns' lengths, the foreign keys to `users`, the partial unique indexes, the drafts' and the trash's indexes, the `FinishedOutsideTheTrash` filter, and the `ck_…_complete` constraint.
- `AddBusinessItems` and `AddSubitems`: the row-level security policy's SQL.

The API:

- `BusinessItemContract` and `SubitemContract`: the update request's `ToFields`, `UnchangeableCanonicalId`, the response's `From`, and the page.
- `BusinessItemEndpoints` and `SubitemEndpoints`: `Codes.InTrash`, `NotInTrash`, and `RestoreConflict`, `IfMatchDescription`, the `Move` enum and `MoveAsync`, `WriteOf`, `SaveAsync`, `ConflictProblem`, `RestoreConflictProblem`, and the log messages for a lost race.
- `BusinessItemListQuery` and `SubitemListQuery`: the list request, `DefaultLimit` and `MaxLimit`, and `ApplyTo`, `CursorAfter`, `ParseCursor`, `Fingerprint`, `ParseLimit`, and `ParseSort`.
- `BusinessItemSort` and `SubitemSort`: the default, the `UpdatedAt`, `DeletedAt`, and `Id` sort fields, and `Parse`.
- `BusinessItemUniqueness` and `SubitemUniqueness`: `TakenAsync`, `TakenBy`, and `TakenError`.
- `Program.cs`: the route group that maps each entity's endpoints.

The web client:

- Nearly the same but for their names: `…-edit-conflict.tsx`, `…-draft-badge.tsx`, `…-label.ts`, `…-problem.ts`, `…-trash-toast.ts`, and `…-editor.tsx`.
- The same in shape, with their own fields: `…-queries.ts`, `…-mutations.ts`, including `ifMatch`, which is the same in both, `…-form.ts`, `…-messages.ts`, `…-unsaved-edits.tsx`, `…-drafts-page.tsx`, `…-trash-page.tsx`, `…-address.ts`, `…-details.tsx`, `…-form-view.tsx`, `…-columns.tsx`, and the new and trashed pages.

The demo data and the tests:

- `DemoDataSet`: `Items` and `TrashedItems`, `CreateItem`, and `DemoUser.ItemId`.
- `DemoDataSetTests`: the test of each entity's demo data.
- `stub-api.ts`: each entity's fixture, list, and page.
- The domain type's tests, the operations' database tests, file by file, and the SPA's tests, file by file, as the table above pairs them. The subitems' database tests copy `CreateBusinessItemAsync` into five files.

The two trashes differ too: the subitem trash restores each subitem from its own page, rather than from its row (see [debt](../debt.md#the-subitem-trash-restores-from-each-subitems-page-rather-than-its-row)). Copy the business items' trash.
