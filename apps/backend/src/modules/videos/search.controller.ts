import { Controller, Get, Query } from "@nestjs/common";
import { VideosService } from "./videos.service";

@Controller(["search", "api/search"])
export class SearchController {
  constructor(private readonly videosService: VideosService) {}

  @Get()
  search(
    @Query("q") q?: string,
    @Query("type") type?: "VIDEO" | "SHORT" | "ALL",
    @Query("category") category?: string,
    @Query("channelId") channelId?: string,
    @Query("channelIds") channelIds?: string,
    @Query("groupId") groupId?: string,
    @Query("groupIds") groupIds?: string,
    @Query("includeGroups") includeGroups?: string,
    @Query("sort") sort?: "latest" | "popular" | "oldest" | "relevance",
    @Query("limit") limit?: number,
    @Query("offset") offset?: number,
  ) {
    return this.videosService.findAll({
      search: q,
      type,
      category,
      channelId,
      channelIds,
      groupId,
      groupIds,
      includeGroups,
      sort,
      limit,
      offset,
    });
  }
}
