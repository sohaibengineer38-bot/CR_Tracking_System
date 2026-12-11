using System.Security.Claims;
using CrTracking.Api.Data;
using CrTracking.Api.Models;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CrTracking.Api.Controllers;

[ApiController]
[Route("api/dashboard")]
[Authorize]
public sealed class DashboardController(IDbConnectionFactory dbFactory) : ControllerBase
{
    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary()
    {
        var role = User.FindFirstValue(ClaimTypes.Role);
        var canViewFinancials = AppRoles.CanViewFinancials(role);

        await using var conn = dbFactory.CreateConnection();
        var projects = (await conn.QueryAsync<ProjectEntity>(
            "SELECT * FROM projects ORDER BY created_at ASC")).ToList();
        var crs = (await conn.QueryAsync<ChangeRequestEntity>(
            "SELECT * FROM change_requests")).ToList();
        var docCounts = (await conn.QueryAsync<(string CrId, string Category)>(
            "SELECT DISTINCT cr_id AS CrId, category AS Category FROM documents")).ToList();

        var docsByCr = docCounts
            .GroupBy(x => x.CrId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.Category).ToHashSet());

        static bool IsPendingSd(ChangeRequestEntity c) =>
            c.CrStatus is not ("Completed" or "Cancelled") &&
            c.SdStatus is "Not Started" or "In Preparation" or "In Review";

        static bool IsPendingUat(ChangeRequestEntity c) =>
            c.CrStatus is not ("Completed" or "Cancelled") &&
            c.UatStatus is "Pending UAT" or "In Progress" or "Failed / Rework";

        var totalManDays = canViewFinancials ? crs.Sum(c => c.ManDays ?? 0) : 0;
        var inProgressManDays = canViewFinancials
            ? crs.Where(c => c.CrStatus == "In Progress").Sum(c => c.ManDays ?? 0)
            : 0;
        var completedManDays = canViewFinancials
            ? crs.Where(c => c.CrStatus == "Completed").Sum(c => c.ManDays ?? 0)
            : 0;

        int CountDoc(string category) =>
            crs.Count(c => docsByCr.TryGetValue(c.Id, out var set) && set.Contains(category));

        var stats = new
        {
            totalProjects = projects.Count,
            totalCrs = crs.Count,
            inProgress = crs.Count(c => c.CrStatus == "In Progress"),
            completed = crs.Count(c => c.CrStatus == "Completed"),
            onHold = crs.Count(c => c.CrStatus == "On Hold"),
            notStarted = crs.Count(c => c.CrStatus == "Not Started"),
            cancelled = crs.Count(c => c.CrStatus == "Cancelled"),
            pendingSdSignOff = crs.Count(IsPendingSd),
            pendingUat = crs.Count(IsPendingUat),
            totalManDays,
            inProgressManDays,
            completedManDays,
            brdAttachedCount = CountDoc(DocumentCategories.BrdDocument),
            manDaysDocAttachedCount = canViewFinancials ? CountDoc(DocumentCategories.ManDaysBreakdown) : 0,
            poAttachedCount = canViewFinancials ? CountDoc(DocumentCategories.PurchaseOrder) : 0,
            sdAttachedCount = CountDoc(DocumentCategories.SdDocument),
            testCasesAttachedCount = CountDoc(DocumentCategories.TestCases)
        };

        var projectSummaries = projects.Select(p =>
        {
            var bucketCrs = crs.Where(c => c.ProjectId == p.Id).ToList();
            return new
            {
                project = ProjectsController.ToDto(p),
                totalCrs = bucketCrs.Count,
                inProgress = bucketCrs.Count(c => c.CrStatus == "In Progress"),
                completed = bucketCrs.Count(c => c.CrStatus == "Completed"),
                onHold = bucketCrs.Count(c => c.CrStatus == "On Hold"),
                pendingSdSignOff = bucketCrs.Count(IsPendingSd),
                pendingUat = bucketCrs.Count(IsPendingUat),
                totalManDays = canViewFinancials ? bucketCrs.Sum(c => c.ManDays ?? 0) : 0
            };
        }).ToList();

        return Ok(new { stats, projectSummaries, canViewFinancials });
    }
}
