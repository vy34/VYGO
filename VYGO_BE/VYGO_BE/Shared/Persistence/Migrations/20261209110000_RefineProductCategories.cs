using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261209110000_RefineProductCategories")]
public sealed class RefineProductCategories : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            INSERT INTO [SupplierCategories] ([Code], [NameVi], [NameEn], [SortOrder]) VALUES
                (N'tea', N'Trà & trà thảo mộc', N'Tea & herbal infusions', 10),
                (N'beverages', N'Đồ uống pha sẵn', N'Ready-to-drink beverages', 11),
                (N'dairy', N'Sữa & sản phẩm từ sữa', N'Dairy products', 12),
                (N'snacks', N'Bánh kẹo & đồ ăn nhẹ', N'Bakery, confectionery & snacks', 13),
                (N'instant-food', N'Thực phẩm ăn liền', N'Instant foods', 14),
                (N'condiments', N'Gia vị & nước xốt', N'Seasonings & sauces', 15),
                (N'ingredients', N'Nguyên liệu thực phẩm', N'Food ingredients', 16),
                (N'seeds', N'Giống cây trồng', N'Crop seeds', 17),
                (N'grains', N'Ngũ cốc khác', N'Other grains', 18);
            UPDATE [SupplierCategories]
            SET [NameVi] = N'Thực phẩm chế biến khác', [NameEn] = N'Other processed foods'
            WHERE [Code] = N'processed';
            UPDATE [SupplierCategories] SET [SortOrder] = 99 WHERE [Code] = N'other';
            """);

        ReclassifyProducts(migrationBuilder, reverse: false);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        ReclassifyProducts(migrationBuilder, reverse: true);

        migrationBuilder.Sql("""
            DELETE FROM [SupplierCategories]
            WHERE [Code] IN (N'tea', N'beverages', N'dairy', N'snacks', N'instant-food', N'condiments',
                N'ingredients', N'seeds', N'grains');
            UPDATE [SupplierCategories]
            SET [NameVi] = N'Thực phẩm chế biến', [NameEn] = N'Processed food'
            WHERE [Code] = N'processed';
            UPDATE [SupplierCategories] SET [SortOrder] = 9 WHERE [Code] = N'other';
            """);
    }

    private static void ReclassifyProducts(MigrationBuilder migrationBuilder, bool reverse)
    {
        var original = reverse ? "[NewCode]" : "[OldCode]";
        var target = reverse ? "[OldCode]" : "[NewCode]";

        migrationBuilder.Sql($"""
            DECLARE @Changes TABLE (
                [SellerId] uniqueidentifier NOT NULL,
                [SourceId] nvarchar(100) NOT NULL,
                [FromCode] nvarchar(30) NOT NULL,
                [ToCode] nvarchar(30) NOT NULL
            );

            -- Match imported product IDs, titles and previous categories to preserve unrelated catalog edits.
            UPDATE product
            SET [CategoryCode] = mapping.{target}
            OUTPUT inserted.[SellerProfileId], inserted.[OnboardingProductId], deleted.[CategoryCode], inserted.[CategoryCode]
                INTO @Changes
            FROM [Products] AS product
            JOIN (VALUES
                (N'catalog-3700247713-02', N'Yến mạch Organic Vinamit 450g', N'other', N'grains'),
                (N'catalog-3700247713-10', N'Thanh hạt dinh dưỡng Vinamit 450g', N'other', N'snacks'),
                (N'catalog-2900326375-01', N'Nha đam đông lạnh IQF Nafoods', N'fruit', N'ingredients'),
                (N'catalog-2700224457-02', N'Nước dứa nguyên chất DOVECO Tetra Prisma', N'fruit', N'beverages'),
                (N'catalog-2700224457-08', N'Nước lạc tiên cô đặc DOVECO', N'fruit', N'ingredients'),
                (N'catalog-2700224457-09', N'Nước dứa cô đặc DOVECO', N'fruit', N'ingredients'),
                (N'catalog-0300588569-01', N'Sữa tươi nguyên chất tiệt trùng Vinamilk Green Farm A2', N'processed', N'dairy'),
                (N'catalog-0300588569-02', N'Sữa tươi tiệt trùng Vinamilk Green Farm cao đạm ít béo', N'processed', N'dairy'),
                (N'catalog-0300588569-03', N'Sữa tươi nguyên chất tiệt trùng Vinamilk Green Farm Organic', N'processed', N'dairy'),
                (N'catalog-0300588569-04', N'Sữa chua ít đường Vinamilk Green Farm', N'processed', N'dairy'),
                (N'catalog-0300588569-05', N'Sữa chua uống thanh trùng Vinamilk Green Farm ít đường 200 ml', N'processed', N'dairy'),
                (N'catalog-2901899178-01', N'Sữa tươi tiệt trùng nguyên chất TH true MILK 1 L', N'processed', N'dairy'),
                (N'catalog-2901899178-02', N'Sữa tươi tiệt trùng có đường TH true MILK 180 ml', N'processed', N'dairy'),
                (N'catalog-2901899178-03', N'Sữa tươi tiệt trùng ít đường TH true MILK 180 ml', N'processed', N'dairy'),
                (N'catalog-2901899178-04', N'Sữa tươi tiệt trùng hương dâu tự nhiên TH true MILK 180 ml', N'processed', N'dairy'),
                (N'catalog-2901899178-05', N'Sữa tươi tiệt trùng sô cô la nguyên chất TH true MILK 180 ml', N'processed', N'dairy'),
                (N'catalog-0300808687-01', N'Mì Hảo Hảo tôm chua cay', N'processed', N'instant-food'),
                (N'catalog-0300808687-02', N'Hảo Hảo Premium hương vị mì tôm chua cay', N'processed', N'instant-food'),
                (N'catalog-0300808687-03', N'Mì ly Modern lẩu Thái tôm', N'processed', N'instant-food'),
                (N'catalog-0300808687-04', N'Phở Đệ Nhất hương vị phở bò', N'processed', N'instant-food'),
                (N'catalog-0300808687-05', N'Miến Phú Hương hương vị sườn heo', N'processed', N'instant-food'),
                (N'catalog-0304475742-01', N'Nước mắm Cholimex 35 độ đạm 150 ml', N'processed', N'condiments'),
                (N'catalog-0304475742-02', N'Tương ớt Cholimex 270 g', N'processed', N'condiments'),
                (N'catalog-0304475742-02', N'Tương ớt Cholimex 250 g', N'processed', N'condiments'),
                (N'catalog-0304475742-03', N'Tương đen Phở Cholimex 520 g', N'processed', N'condiments'),
                (N'catalog-0304475742-04', N'Ớt sa tế Cholimex 150 g', N'processed', N'condiments'),
                (N'seed-3600363970-01', N'Bánh Warmly Paris HT 180g', N'processed', N'snacks'),
                (N'seed-3600363970-02', N'Socola thạch trân châu Goody Choco HT Oval 120g', N'processed', N'snacks'),
                (N'seed-3600363970-03', N'Bánh hỗn hợp Emily bát giác Sen Xanh dương HG 150g', N'processed', N'snacks'),
                (N'seed-3600363970-04', N'Bánh hỗn hợp Emily Đỏ HN 300g', N'processed', N'snacks'),
                (N'seed-3600363970-05', N'Hộp quà cao cấp Phúc Song Lân 741g', N'processed', N'snacks'),
                (N'seed-3600363970-06', N'Kẹo dẻo nước ép trái cây Cheery vị Chanh dây HN 100g', N'processed', N'snacks'),
                (N'seed-1400112623-06', N'Gelatin thực phẩm và đồ uống', N'other', N'ingredients'),
                (N'seed-0102109239-01', N'Kendo Bánh trứng cuộn vị Socola Dừa 90g', N'processed', N'snacks'),
                (N'seed-0102109239-02', N'Staff bánh mì nhân khoai môn', N'processed', N'snacks'),
                (N'seed-0102109239-03', N'Staff bánh mì kẹp phủ chocolate', N'processed', N'snacks'),
                (N'seed-0102109239-04', N'Staff bánh mì hạt nảy mầm chocolate', N'processed', N'snacks'),
                (N'seed-0102109239-05', N'Bánh Trung Thu Hữu Nghị hộp 2 chiếc', N'processed', N'snacks'),
                (N'seed-0102109239-06', N'Hộp quà Lộc Xuân Như Ý 542g', N'processed', N'snacks'),
                (N'seed-5800000696-01', N'Sữa Tươi Thanh Trùng Nguyên Chất 950ml', N'processed', N'dairy'),
                (N'seed-5800000696-02', N'Sữa Tươi Thanh Trùng Ít Đường 450 ml', N'processed', N'dairy'),
                (N'seed-5800000696-03', N'Sữa Tươi Tiệt Trùng Có Đường 180ml', N'processed', N'dairy'),
                (N'seed-5800000696-04', N'Sữa Chua Uống Dâu Tây 200ml', N'processed', N'dairy'),
                (N'seed-5800000696-05', N'Sữa Chua Dâu Tằm 100g', N'processed', N'dairy'),
                (N'seed-5800000696-06', N'Thức uống sữa chua lên men đào 450ml', N'processed', N'dairy'),
                (N'seed-0302017440-01', N'CHIN-SU Hủ tiếu Story Hủ tiếu Mỹ Tho tô có thịt 150g', N'processed', N'instant-food'),
                (N'seed-0302017440-02', N'CHIN-SU Phở Story Phở Thìn Bờ Hồ gói có thịt 131g', N'processed', N'instant-food'),
                (N'seed-0302017440-03', N'CHIN-SU Phở Story Phở Pasteur gói 82g', N'processed', N'instant-food'),
                (N'seed-0302017440-04', N'Mì khoai tây Omachi xốt tôm phô mai trứng muối 105g', N'processed', N'instant-food'),
                (N'seed-0302017440-05', N'Mì trộn Omachi Spaghetti xốt bò 90g', N'processed', N'instant-food'),
                (N'seed-0302017440-06', N'Phở gà CHIN-SU (có thịt thật)', N'processed', N'instant-food'),
                (N'seed-1400371184-01', N'Thanh gạo lứt ngũ cốc rong biển Trái cây', N'processed', N'snacks'),
                (N'seed-1400371184-02', N'Thanh ngũ cốc gạo lứt rong biển', N'processed', N'snacks'),
                (N'seed-1400371184-03', N'Bánh tráng khoai tây nướng - vị phô mai trứng muối', N'processed', N'snacks'),
                (N'seed-1400371184-04', N'Bánh tráng khoai tây nướng - vị rong biển', N'processed', N'snacks'),
                (N'seed-1400371184-05', N'Bánh tráng khoai tây nướng - vị gà lá chanh', N'processed', N'snacks'),
                (N'seed-1400371184-06', N'Bánh tráng khoai tây nướng - vị bắp mật ong', N'processed', N'snacks'),
                (N'seed-0101218588-01', N'Sữa chua hương xoài', N'processed', N'dairy'),
                (N'seed-0101218588-02', N'Sữa chua có đường 100g', N'processed', N'dairy'),
                (N'seed-0101218588-03', N'Thức uống cacao yến mạch IZZI Choco Oats 180ml', N'processed', N'beverages'),
                (N'seed-0101218588-04', N'Sữa tiệt trùng có đường IZZI S+ 180ml', N'processed', N'dairy'),
                (N'seed-0101218588-05', N'Sữa chua uống IZZI Yotuti hương cam 180ml', N'processed', N'dairy'),
                (N'seed-0101218588-06', N'Thức uống sữa + trái cây hương cam 110ml', N'processed', N'dairy'),
                (N'seed-0101341616-01', N'Trà Lài Cozy Premium', N'other', N'tea'),
                (N'seed-0101341616-02', N'Trà Ô Long Cozy Premium', N'other', N'tea'),
                (N'seed-0101341616-03', N'Trà Đen Cozy Premium', N'other', N'tea'),
                (N'seed-0101341616-04', N'Trà hương sâm dứa Tam Mã (trà túi lọc)', N'other', N'tea'),
                (N'seed-0101341616-05', N'Bột Matcha Cozy Premium', N'other', N'tea'),
                (N'seed-0101341616-06', N'Trà Kombucha vị chanh gừng', N'other', N'beverages'),
                (N'seed-5800234888-01', N'Trà Lài Cấp Trung Túi 250gr', N'other', N'tea'),
                (N'seed-5800234888-02', N'Trà Sâm Dứa Tâm Châu Túi 250Gr', N'other', N'tea'),
                (N'seed-5800234888-03', N'Matcha Premium hũ 40 g', N'other', N'tea'),
                (N'seed-5800234888-04', N'Trà Atisô gừng túi lọc hộp 50g', N'other', N'tea'),
                (N'seed-5800234888-05', N'Trà Đen Túi Lọc Tâm Châu 50g', N'other', N'tea'),
                (N'seed-0101449271-01', N'Giống lúa thuần chất lượng Thiên ưu 8', N'other', N'seeds'),
                (N'seed-0101449271-02', N'Giống lúa thuần chất lượng cao Đài Thơm 8', N'other', N'seeds'),
                (N'seed-0101449271-03', N'Giống lúa thuần năng suất chất lượng VNR20', N'other', N'seeds'),
                (N'seed-0101449271-04', N'Giống lúa lai F1 LY006', N'other', N'seeds'),
                (N'seed-0101449271-05', N'Giống lúa Japonica chất lượng J01', N'other', N'seeds'),
                (N'seed-0101449271-06', N'Giống lúa thuần Bắc Hương 9', N'other', N'seeds')
            ) AS mapping ([SourceId], [NameVi], [OldCode], [NewCode])
                ON mapping.[SourceId] = product.[OnboardingProductId]
                AND mapping.[NameVi] = product.[NameVi]
                AND mapping.{original} = product.[CategoryCode];

            INSERT INTO [SellerCategory] ([SellerId], [CategoryCode])
            SELECT DISTINCT change.[SellerId], change.[ToCode]
            FROM @Changes AS change
            WHERE NOT EXISTS (
                SELECT 1 FROM [SellerCategory] AS tag
                WHERE tag.[SellerId] = change.[SellerId] AND tag.[CategoryCode] = change.[ToCode]
            );

            DELETE tag
            FROM [SellerCategory] AS tag
            WHERE EXISTS (
                SELECT 1 FROM @Changes AS change
                WHERE change.[SellerId] = tag.[SellerId] AND change.[FromCode] = tag.[CategoryCode]
            )
            AND NOT EXISTS (
                SELECT 1 FROM [Products] AS product
                WHERE product.[SellerProfileId] = tag.[SellerId] AND product.[CategoryCode] = tag.[CategoryCode]
            );

            -- Patch only the matching onboarding item, keeping all other fields and submitted evidence intact.
            DECLARE @RecordId uniqueidentifier, @CategoryPath nvarchar(100), @CategoryCode nvarchar(30);
            DECLARE onboarding_items CURSOR LOCAL FAST_FORWARD FOR
                SELECT record.[Id], CONCAT(N'$.products[', item.[key], N'].category'), change.[ToCode]
                FROM @Changes AS change
                JOIN [SellerProfiles] AS seller ON seller.[Id] = change.[SellerId]
                JOIN [OnboardingRecords] AS record ON record.[OwnerId] = seller.[OwnerUserId] AND record.[Role] = N'Seller'
                CROSS APPLY OPENJSON(CASE WHEN ISJSON(record.[DraftJson]) = 1 THEN record.[DraftJson] END, N'$.products') AS item
                CROSS APPLY OPENJSON(CASE WHEN item.[type] = 5 THEN item.[value] END)
                    WITH ([id] nvarchar(100), [category] nvarchar(30)) AS details
                WHERE TRY_CONVERT(int, item.[key]) IS NOT NULL
                    AND details.[id] = change.[SourceId] AND details.[category] = change.[FromCode];

            OPEN onboarding_items;
            FETCH NEXT FROM onboarding_items INTO @RecordId, @CategoryPath, @CategoryCode;
            WHILE @@FETCH_STATUS = 0
            BEGIN
                UPDATE [OnboardingRecords]
                SET [DraftJson] = JSON_MODIFY([DraftJson], @CategoryPath, @CategoryCode)
                WHERE [Id] = @RecordId;
                FETCH NEXT FROM onboarding_items INTO @RecordId, @CategoryPath, @CategoryCode;
            END;
            CLOSE onboarding_items;
            DEALLOCATE onboarding_items;
            """);
    }
}
