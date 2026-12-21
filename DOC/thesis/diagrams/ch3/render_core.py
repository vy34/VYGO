"""Render the Chapter 3 UML figures offline with Pillow and Arial."""

from functools import lru_cache
from math import atan2, cos, sin
from pathlib import Path
import os

from PIL import Image, ImageDraw, ImageFont


HERE = Path(__file__).resolve().parent
FONT_DIR = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
INK = "#192738"
LINE = "#43586a"
EDGE = "#8b9baa"
PAPER = "#ffffff"
BLUE = "#edf3f8"
HEADER = "#e2ebf3"
GUARD = "#f7f1e3"


@lru_cache
def font(size, bold=False):
    return ImageFont.truetype(str(FONT_DIR / ("arialbd.ttf" if bold else "arial.ttf")), size)


def label(draw, point, text, size=27, bold=False):
    draw.multiline_text(
        point, text, font=font(size, bold), fill=INK, anchor="mm",
        align="center", spacing=5,
    )


def connect(draw, points, arrow=True):
    draw.line(points, fill=LINE, width=3, joint="curve")
    if arrow:
        (x0, y0), (x, y) = points[-2:]
        angle = atan2(y - y0, x - x0)
        draw.polygon(
            [(x, y), (x - 15 * cos(angle - .47), y - 15 * sin(angle - .47)),
             (x - 15 * cos(angle + .47), y - 15 * sin(angle + .47))],
            fill=LINE,
        )


def annotation(draw, x, y, text, size=23):
    x1, y1, x2, y2 = draw.textbbox((x, y), text, font=font(size), anchor="mm")
    draw.rectangle((x1 - 5, y1 - 3, x2 + 5, y2 + 3), fill=PAPER)
    label(draw, (x, y), text, size)


def save(image, name):
    image.save(HERE / f"{name}.png", dpi=(190, 190), optimize=True)


def actor(draw, x, y, name):
    draw.ellipse((x - 12, y - 37, x + 12, y - 13), outline=LINE, width=3)
    for a, b in (
        ((x, y - 13), (x, y + 22)), ((x - 24, y), (x + 24, y)),
        ((x, y + 22), (x - 20, y + 43)), ((x, y + 22), (x + 20, y + 43)),
    ):
        draw.line((a, b), fill=LINE, width=3)
    label(draw, (x, y + 64 + 13 * name.count("\n")), name, 25, bold=True)


def dashed(draw, points, size=16):
    """Draw a dashed polyline that ends in an open arrowhead."""
    for (x, y), (ex, ey) in zip(points, points[1:]):
        dx, dy = ex - x, ey - y
        length = (dx ** 2 + dy ** 2) ** .5
        for start in range(0, int(length), 13):
            end = min(start + 7, length)
            draw.line((x + dx * start / length, y + dy * start / length,
                       x + dx * end / length, y + dy * end / length), fill=LINE, width=3)
    (x0, y0), (x, y) = points[-2:]
    angle = atan2(y - y0, x - x0)
    for direction in (-.5, .5):
        draw.line((x, y, x - size * cos(angle + direction), y - size * sin(angle + direction)),
                  fill=LINE, width=3)


def use_cases(name, height, title, actors, cases, associations, deps=()):
    """Actors outside the system boundary, use cases in one column inside it.

    deps holds (source, target, stereotype). The target sits directly above or
    below the source, so the dependency is a short vertical dashed arrow.
    """
    image = Image.new("RGB", (1120, height), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rectangle((203, 14, 917, height - 14), outline=LINE, width=3)
    label(draw, (560, 46), title, 28, bold=True)
    for actor_id, case_id in associations:
        x, y, _ = actors[actor_id]
        target = cases[case_id][0]
        inner = 1 if x < 560 else -1
        connect(draw, [(x + inner * 24, y), (560 - inner * 247, target)], arrow=False)
    for source, target, stereotype in deps:
        sy, ty = cases[source][0], cases[target][0]
        step = 37 if ty > sy else -37
        dashed(draw, [(560, sy + step), (560, ty - step)])
        annotation(draw, 640, (sy + ty) / 2, f"«{stereotype}»", 22)
    for y, text in cases.values():
        draw.ellipse((313, y - 37, 807, y + 37), fill=BLUE, outline=LINE, width=3)
        label(draw, (560, y), text, 25 if "\n" in text else 27)
    for x, y, text in actors.values():
        actor(draw, x, y, text)
    save(image, name)


def render_use_cases():
    use_cases(
        "fig-3-01-use-case-overall", 1290, "VYGO",
        {"guest": (90, 170, "Guest"), "buyer": (90, 640, "Buyer"),
         "seller": (1030, 600, "Seller"), "admin": (1030, 1120, "Administrator")},
        {"register": (120, "Register and Sign In"), "browse": (204, "Browse Products and Suppliers"),
         "onboard": (288, "Complete Onboarding"), "source": (372, "Find and Source Suppliers"),
         "rfq": (456, "Negotiate RFQs and Quotations"), "order": (540, "Place and Confirm Orders"),
         "pay": (624, "Pay for Orders"), "fulfil": (708, "Fulfil and Complete Orders"),
         "chat": (792, "Chat and Translate Messages"), "store": (876, "Manage Storefront and Products"),
         "verify": (960, "Verify Suppliers (L1–L3)"), "commission": (1044, "Pay Marketplace Commission"),
         "insight": (1128, "View Workspaces, Trends\nand Calendar"),
         "moderate": (1212, "Moderate Businesses and Orders")},
        [("guest", "register"), ("guest", "browse"), ("buyer", "browse"), ("buyer", "onboard"),
         ("seller", "onboard"), ("seller", "store"), ("seller", "verify"), ("admin", "verify"),
         ("buyer", "source"), ("seller", "source"), ("buyer", "rfq"), ("seller", "rfq"),
         ("buyer", "order"), ("seller", "order"), ("buyer", "pay"), ("seller", "pay"),
         ("buyer", "fulfil"), ("seller", "fulfil"), ("buyer", "chat"), ("seller", "chat"),
         ("seller", "commission"), ("admin", "commission"), ("admin", "moderate"),
         ("buyer", "insight"), ("seller", "insight"), ("admin", "insight")],
    )
    use_cases(
        "fig-3-02-use-case-marketplace", 1010, "VYGO · Accounts and public marketplace",
        {"guest": (90, 360, "Guest"), "buyer": (1030, 610, "Buyer"), "seller": (1030, 860, "Seller")},
        {"register": (120, "Register an Account"), "email": (250, "Verify the Email Address"),
         "login": (345, "Sign In"), "recover": (430, "Recover an Account"),
         "browse": (515, "Browse Products"), "trust": (600, "View a Supplier Trust Report"),
         "review": (685, "Review a Purchased Product"), "sessions": (770, "Manage Active Sessions"),
         "store": (855, "Manage the Storefront"), "publish": (940, "Publish Catalogue Products")},
        [("guest", "register"), ("guest", "login"), ("guest", "recover"), ("guest", "browse"),
         ("guest", "trust"), ("buyer", "sessions"), ("seller", "sessions"), ("buyer", "browse"),
         ("buyer", "trust"), ("seller", "store"), ("seller", "publish"), ("buyer", "review"),
         ("seller", "review")],
        [("email", "register", "extend")],
    )
    use_cases(
        "fig-3-03-use-case-verification", 790, "VYGO · Onboarding and supplier verification",
        {"buyer": (90, 140, "Buyer"), "seller": (90, 380, "Seller"), "admin": (1030, 600, "Administrator")},
        {"buyer_onb": (120, "Complete Buyer Onboarding"), "seller_onb": (205, "Complete Seller Onboarding"),
         "check": (335, "Check a Business Document"), "l3": (420, "Submit an L3 Application"),
         "review": (505, "Review L1/L2 Verification"),
         "approve": (590, "Review and Approve\nan L3 Application"), "mfa": (720, "Set Up and Verify MFA")},
        [("buyer", "buyer_onb"), ("seller", "seller_onb"), ("seller", "check"), ("seller", "l3"),
         ("admin", "review"), ("admin", "approve"), ("admin", "mfa")],
        [("check", "seller_onb", "extend"), ("approve", "mfa", "include")],
    )
    use_cases(
        "fig-3-04-use-case-matching-rfq", 745, "VYGO · Matching, sourcing, RFQs and chat",
        {"buyer": (90, 300, "Buyer"), "seller": (1030, 420, "Seller")},
        {"match": (120, "Find Matching Suppliers"), "source": (205, "Publish a Sourcing Request"),
         "propose": (290, "Submit a Sourcing Proposal"), "send": (375, "Send an RFQ"),
         "respond": (460, "Respond to an RFQ"), "chat": (545, "Chat with a Trading Partner"),
         "translate": (675, "Translate a Message")},
        [("buyer", "match"), ("buyer", "source"), ("seller", "propose"), ("buyer", "send"),
         ("seller", "respond"), ("buyer", "chat"), ("seller", "chat")],
        [("translate", "chat", "extend")],
    )
    use_cases(
        "fig-3-05-use-case-quote-order", 755, "VYGO · Quotations and orders",
        {"seller": (90, 380, "Seller"), "buyer": (1030, 450, "Buyer")},
        {"quote": (120, "Publish a Quotation"), "assist": (250, "Draft a Quotation\nwith the Assistant"),
         "compare": (345, "Compare Quotations"), "order": (430, "Place an Order"),
         "review": (515, "Review a Placed Order"), "amend": (600, "Propose an Order Amendment"),
         "team": (685, "Manage the Seller Team")},
        [("seller", "quote"), ("buyer", "compare"), ("buyer", "order"), ("seller", "review"),
         ("seller", "amend"), ("buyer", "amend"), ("seller", "team")],
        [("assist", "quote", "extend")],
    )
    use_cases(
        "fig-3-06-use-case-fulfilment", 630, "VYGO · Payment, fulfilment and completion",
        {"seller": (90, 330, "Seller"), "buyer": (1030, 330, "Buyer")},
        {"deliver": (120, "Record Delivery"), "receipt": (208, "Acknowledge Delivery\nand Record Inspection"),
         "submit": (296, "Submit a Payment"), "confirm": (380, "Confirm a Payment"),
         "case": (464, "Resolve an Order Case"), "complete": (548, "Confirm Order Completion")},
        [("seller", "deliver"), ("buyer", "receipt"), ("buyer", "submit"), ("seller", "confirm"),
         ("seller", "case"), ("buyer", "case"), ("seller", "complete"), ("buyer", "complete")],
    )
    use_cases(
        "fig-3-07-use-case-commission-admin", 615, "VYGO · Commission and administration",
        {"seller": (90, 170, "Seller"), "admin": (1030, 420, "Administrator")},
        {"accept": (120, "Accept the Commission Policy"), "pay": (205, "Pay Marketplace Commission"),
         "review": (290, "Review a Commission Payment"),
         "restrict": (375, "Restrict a Seller with\nUnpaid Commission"),
         "moderate": (460, "Suspend or Restore\na Business"), "monitor": (545, "Monitor Orders and Revenue")},
        [("seller", "accept"), ("seller", "pay"), ("admin", "review"), ("admin", "restrict"),
         ("admin", "moderate"), ("admin", "monitor")],
    )
    use_cases(
        "fig-3-08-use-case-insight", 545, "VYGO · Workspaces and market insight",
        {"guest": (90, 150, "Guest"), "buyer": (90, 390, "Buyer"),
         "seller": (1030, 170, "Seller"), "admin": (1030, 400, "Administrator")},
        {"workspace": (120, "View the Role Workspace"), "trends": (205, "View Market Trends"),
         "calendar": (290, "Manage the Trading Calendar"), "notice": (375, "Receive Notifications"),
         "digest": (460, "Subscribe to Product Updates")},
        [("buyer", "workspace"), ("seller", "workspace"), ("admin", "workspace"), ("guest", "trends"),
         ("buyer", "trends"), ("seller", "trends"), ("buyer", "calendar"), ("seller", "calendar"),
         ("admin", "calendar"), ("buyer", "notice"), ("seller", "notice"), ("admin", "notice"),
         ("buyer", "digest")],
    )


class Activity:
    def __init__(self, lanes, height):
        self.width = 1120
        self.lane_width = self.width / len(lanes)
        self.image = Image.new("RGB", (self.width, height), PAPER)
        self.draw = ImageDraw.Draw(self.image)
        self.nodes = {}
        self.guards = []
        self.draw.rectangle((1, 1, self.width - 2, height - 2), outline=EDGE, width=2)
        self.draw.rectangle((2, 2, self.width - 3, 58), fill=HEADER, outline=EDGE, width=2)
        for i, name in enumerate(lanes):
            x = round(i * self.lane_width)
            if i:
                self.draw.line((x, 0, x, height), fill=EDGE, width=2)
            label(self.draw, (x + self.lane_width / 2, 30), name, 25, bold=True)

    def add(self, key, lane, y, text="", kind="action", offset=0):
        x = round((lane + .5) * self.lane_width) + offset
        if kind == "action":
            w = min(round(self.lane_width) - 36, 296) / 2
            h = 27 if "\n" not in text else 41
        elif kind == "decision":
            w, h = min(round(self.lane_width) - 38, 267) / 2, 47
        else:
            w = h = 12
        self.nodes[key] = (x, y, w, h, text, kind)

    def link(self, first, last, via=(), guard=None):
        a, b = self.nodes[first], self.nodes[last]
        # Follow the segment direction when selecting which side of a shape to touch.
        def dock(node, point):
            x, y, w, h, _, _ = node
            px, py = point
            if abs(px - x) > abs(py - y):
                return (x + w if px > x else x - w, y)
            return (x, y + h if py > y else y - h)

        connect(self.draw, [
            dock(a, via[0] if via else b[:2]),
            *via,
            dock(b, via[-1] if via else a[:2]),
        ])
        if guard:
            self.guards.append(guard)

    def steps(self, *nodes):
        for first, last in zip(nodes, nodes[1:]):
            self.link(first, last)

    def finish(self, name):
        for x, y, w, h, text, kind in self.nodes.values():
            box = (x - w, y - h, x + w, y + h)
            if kind == "action":
                self.draw.rounded_rectangle(box, radius=14, fill=BLUE, outline=LINE, width=3)
            elif kind == "decision":
                points = [(x, y - h), (x + w, y), (x, y + h), (x - w, y)]
                self.draw.polygon(points, fill=GUARD)
                self.draw.line(points + [points[0]], fill=LINE, width=3, joint="curve")
            elif kind == "merge":
                points = [(x, y - h), (x + w, y), (x, y + h), (x - w, y)]
                self.draw.polygon(points, fill=GUARD, outline=LINE, width=2)
            else:
                self.draw.ellipse(box, fill=LINE if kind == "start" else PAPER, outline=LINE, width=3)
                if kind == "end":
                    self.draw.ellipse((x - 7, y - 7, x + 7, y + 7), fill=LINE)
            if text:
                label(self.draw, (x, y), text, 24 if kind == "action" else 21)
        for x, y, guard in self.guards:
            annotation(self.draw, x, y, f"[{guard}]", 22)
        save(self.image, name)


def onboarding_activity():
    a = Activity(["Seller", "System", "Administrator"], 1090)
    for node in (
        ("start", 0, 89, "", "start"),
        ("enter", 0, 170, "Enter details and attach\navailable evidence"),
        ("save", 1, 257, "Complete onboarding\nand save declaration"),
        ("evidence", 1, 382, "Evidence\nsubmitted?", "decision"),
        ("no_case", 0, 500, "Onboarding complete"),
        ("no_end", 0, 566, "", "end"),
        ("queue", 1, 522, "Submit relevant\nverification cases"),
        ("l1", 2, 522, "Review and decide L1\nwhere required"),
        ("l2", 2, 688, "L1 approved;\nL2 pending?", "decision"),
        ("review", 2, 821, "Check certificates and\nrecord L2 decision"),
        ("merge", 1, 903, "", "merge"),
        ("update", 1, 977, "Recalculate trust\nand show outcome"),
        ("end", 1, 1052, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "enter", "save", "evidence")
    a.link("evidence", "no_case", [(187, 382)], (268, 365, "no"))
    a.steps("no_case", "no_end")
    a.link("evidence", "queue", guard=(603, 451, "yes"))
    a.steps("queue", "l1", "l2")
    a.link("l2", "review", guard=(964, 752, "yes"))
    a.link("l2", "merge", [(560, 688)], (704, 669, "no"))
    a.link("review", "merge", [(933, 903)])
    a.steps("merge", "update", "end")
    a.finish("fig-3-10-activity-onboarding")


def l3_activity():
    a = Activity(["Seller", "System", "Reviewer", "Approver"], 1180)
    for node in (
        ("start", 0, 88, "", "start"),
        ("submit", 0, 170, "Submit scoped dossier\nand evidence"),
        ("valid", 1, 286, "Eligible to\nsubmit?", "decision"),
        ("refuse", 0, 391, "Show submission\nrequirements"),
        ("refused", 0, 465, "", "end"),
        ("freeze", 1, 426, "Freeze dossier\nand policy version"),
        ("review", 2, 426, "Claim with MFA and\ncheck the reference"),
        ("ready", 2, 579, "Evidence\nsufficient?", "decision"),
        ("return", 1, 678, "Record changes\nrequested or rejection"),
        ("returned", 1, 755, "", "end"),
        ("approve", 3, 725, "Approve with MFA,\nreason and expiry"),
        ("recheck", 1, 876, "Conditions\nstill met?", "decision"),
        ("block", 3, 1010, "See reason for\nblocked approval"),
        ("blocked", 3, 1100, "", "end"),
        ("grant", 1, 1046, "Issue scoped grant\nand update trust"),
        ("end", 1, 1132, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "submit", "valid")
    a.link("valid", "refuse", [(140, 286)], (234, 268, "no"))
    a.steps("refuse", "refused")
    a.link("valid", "freeze", guard=(465, 340, "yes"))
    a.steps("freeze", "review", "ready")
    a.link("ready", "return", [(420, 579)], (528, 563, "no"))
    a.steps("return", "returned")
    a.link("ready", "approve", [(980, 579)], (841, 562, "yes"))
    a.link("approve", "recheck", [(980, 795), (420, 795)])
    a.link("recheck", "block", [(980, 876)], (782, 858, "no"))
    a.steps("block", "blocked")
    a.link("recheck", "grant", guard=(466, 961, "yes"))
    a.steps("grant", "end")
    a.finish("fig-3-12-activity-l3")


def matching_activity():
    a = Activity(["System", "Buyer", "Seller"], 1095)
    for node in (
        ("start", 1, 90, "", "start"),
        ("need", 1, 169, "Define sourcing need"),
        ("path", 1, 300, "Discovery\npath?", "decision"),
        ("rank", 0, 300, "Rank suppliers with\nreasons and warnings"),
        ("pick", 1, 514, "Inspect trust report\nand select supplier"),
        ("publish", 1, 424, "Publish sourcing\nrequest"),
        ("proposal", 2, 424, "Submit proposal"),
        ("choose", 1, 638, "Select proposal"),
        ("merge", 1, 743, "", "merge"),
        ("send", 1, 824, "Prepare and send RFQ"),
        ("record", 0, 914, "Validate and record RFQ"),
        ("notify", 2, 980, "Receive RFQ notice"),
        ("end", 2, 1055, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "need", "path")
    a.link("path", "rank", guard=(381, 281, "matching"))
    a.link("rank", "pick", [(187, 514)])
    a.link("pick", "merge", [(392, 514), (392, 743)])
    a.link("path", "publish", guard=(677, 360, "sourcing request"))
    a.steps("publish", "proposal")
    a.link("proposal", "choose", [(933, 638)])
    a.steps("choose", "merge", "send", "record")
    a.link("record", "notify", [(187, 980)])
    a.steps("notify", "end")
    a.finish("fig-3-13-activity-matching-rfq")


def order_activity():
    a = Activity(["Buyer", "System", "Seller"], 1210)
    for node in (
        ("start", 2, 90, "", "start"),
        ("draft", 2, 160, "Prepare and send\nquotation"),
        ("publish", 1, 219, "Validate and publish\nquotation"),
        ("choice", 0, 333, "Place order\non these terms?", "decision"),
        ("change", 0, 486, "Request a revision\nor decline offer"),
        ("decline_q", 0, 566, "", "end"),
        ("place", 0, 656, "Place order using\nvalid quotation"),
        ("check", 1, 656, "Record order awaiting\nSeller decision"),
        ("decision", 2, 656, "Seller\ndecision?", "decision"),
        ("record_decline", 2, 511, "Decline order"),
        ("declined", 2, 439, "", "end"),
        ("propose", 2, 784, "Submit revised order"),
        ("buyer_check", 0, 861, "Buyer accepts\nproposal?", "decision"),
        ("pending", 0, 1019, "Review requested changes\nor record refusal"),
        ("not_confirmed", 0, 1103, "", "end"),
        ("confirm", 1, 1072, "Record accepted order\nand agreed ship-by date"),
        ("end", 1, 1158, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "draft", "publish", "choice")
    a.link("choice", "change", guard=(232, 420, "no"))
    a.steps("change", "decline_q")
    a.link("choice", "place", [(351, 333), (351, 597), (187, 597)], (338, 569, "yes"))
    a.steps("place", "check", "decision")
    a.link("decision", "record_decline", guard=(987, 582, "decline"))
    a.steps("record_decline", "declined")
    a.link("decision", "propose", guard=(834, 726, "propose change"))
    a.link("propose", "buyer_check", [(743, 784), (743, 861)])
    a.link("buyer_check", "pending", guard=(227, 947, "no"))
    a.steps("pending", "not_confirmed")
    a.link("buyer_check", "confirm", [(560, 861)], (409, 843, "yes"))
    a.link("decision", "confirm", [(1100, 656), (1100, 1072)], (1025, 945, "confirm"))
    a.steps("confirm", "end")
    a.finish("fig-3-14-activity-order")


def fulfilment_activity():
    a = Activity(["Seller", "Buyer", "System"], 1162)
    for node in (
        ("start", 0, 89, "", "start"),
        ("ship", 0, 164, "Record delivery"),
        ("receipt", 1, 164, "Acknowledge delivery"),
        ("reject", 2, 253, "Rejected\nquantity?", "decision"),
        ("hold", 2, 420, "Open case and\napply hold"),
        ("settle", 1, 420, "Propose settlement"),
        ("agree", 0, 499, "Accept settlement"),
        ("release", 2, 550, "Release hold after\nsettlement is accepted"),
        ("merge", 2, 644, "", "merge"),
        ("inspect", 1, 687, "Record inspection\nwhere required"),
        ("ready", 2, 778, "Ready to\ncomplete?", "decision"),
        ("outstanding", 2, 906, "Keep order open and\nshow pending obligations"),
        ("open_end", 2, 984, "", "end"),
        ("consent", 1, 853, "Confirm completion"),
        ("both", 0, 921, "Confirm completion"),
        ("complete", 2, 1060, "Close order after\nboth consents"),
        ("end", 2, 1133, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "ship", "receipt", "reject")
    a.link("reject", "hold", guard=(994, 338, "yes"))
    a.steps("hold", "settle")
    a.steps("settle", "agree")
    a.link("agree", "release", [(187, 550)])
    a.steps("release", "merge")
    a.link("reject", "merge", [(1100, 253), (1100, 644)], (1058, 316, "no"))
    a.steps("merge", "inspect", "ready")
    a.link("ready", "outstanding", guard=(976, 846, "no"))
    a.steps("outstanding", "open_end")
    a.link("ready", "consent", [(560, 778)], (730, 760, "yes"))
    a.steps("consent", "both")
    a.link("both", "complete", [(187, 1060)])
    a.steps("complete", "end")
    a.finish("fig-3-17-activity-fulfilment")


def amendment_activity():
    a = Activity(["Proposing party", "System", "Counterparty"], 1190)
    for node in (
        ("start", 0, 91, "", "start"),
        ("propose", 0, 167, "Propose amended terms\nwith a reason"),
        ("eligible", 1, 270, "Amendment\nallowed?", "decision"),
        ("blocked", 0, 414, "Show the blocking\ncondition"),
        ("blocked_end", 0, 493, "", "end"),
        ("record", 1, 448, "Record proposal and\nkeep agreed terms"),
        ("review", 2, 448, "Review proposed terms"),
        ("accept", 2, 608, "Accept\nproposal?", "decision"),
        ("reject", 2, 772, "Reject the proposal"),
        ("keep", 2, 902, "Continue with\nexisting terms"),
        ("keep_end", 2, 993, "", "end"),
        ("recheck", 1, 722, "Proposed terms\nstill valid?", "decision"),
        ("refuse", 0, 896, "Show reason for\nrefused acceptance"),
        ("refused", 0, 982, "", "end"),
        ("apply", 1, 944, "Apply agreed terms\nand record history"),
        ("end", 1, 1095, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "propose")
    a.link("propose", "eligible", [(560, 167)])
    a.link("eligible", "blocked", [(187, 270)], (342, 249, "no"))
    a.steps("blocked", "blocked_end")
    a.link("eligible", "record", guard=(600, 354, "yes"))
    a.steps("record", "review", "accept")
    a.link("accept", "reject", guard=(980, 690, "no"))
    a.steps("reject", "keep", "keep_end")
    a.link("accept", "recheck", [(560, 608)], (788, 587, "yes"))
    a.link("recheck", "refuse", [(187, 722)], (340, 704, "no"))
    a.steps("refuse", "refused")
    a.link("recheck", "apply", guard=(607, 833, "yes"))
    a.steps("apply", "end")
    a.finish("fig-3-15-activity-order-amendment")


def registration_activity():
    a = Activity(["Guest", "System"], 1140)
    for node in (
        ("start", 0, 85, "", "start"),
        ("form", 0, 165, "Choose Buyer or Seller\nand enter details"),
        ("valid", 1, 280, "Details valid and\nemail unused?", "decision"),
        ("fix", 0, 280, "Correct the\nhighlighted fields"),
        ("create", 1, 410, "Create the account\nand start a session"),
        ("required", 1, 540, "Email verification\nrequired?", "decision"),
        ("verify", 0, 540, "Open the link or code\nin the verification email"),
        ("confirm", 1, 660, "Confirm the\nemail address"),
        ("merge", 1, 790, "", "merge"),
        ("onboarded", 1, 900, "Onboarding\ncompleted?", "decision"),
        ("onboard", 0, 900, "Complete role\nonboarding"),
        ("onboard_end", 0, 980, "", "end"),
        ("workspace", 1, 1020, "Open the role\nworkspace"),
        ("end", 1, 1095, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "form")
    a.link("form", "valid", [(840, 165)])
    a.link("valid", "fix", guard=(560, 262, "no"))
    a.link("fix", "form")
    a.link("valid", "create", guard=(880, 345, "yes"))
    a.steps("create", "required")
    a.link("required", "verify", guard=(560, 522, "yes"))
    a.link("verify", "confirm", [(280, 660)])
    a.steps("confirm", "merge")
    a.link("required", "merge", [(1060, 540), (1060, 790)], (1040, 600, "no"))
    a.steps("merge", "onboarded")
    a.link("onboarded", "onboard", guard=(560, 882, "no"))
    a.steps("onboard", "onboard_end")
    a.link("onboarded", "workspace", guard=(880, 960, "yes"))
    a.steps("workspace", "end")
    a.finish("fig-3-09-activity-registration")


def document_check_activity():
    a = Activity(["Seller", "System", "Business registry"], 1170)
    for node in (
        ("start", 0, 85, "", "start"),
        ("request", 0, 165, "Request a check of the\nattached document"),
        ("cached", 1, 280, "Recent report for\nthis document?", "decision"),
        ("read", 1, 400, "Read the PDF text layer\nor recognise the page"),
        ("code", 1, 520, "Enterprise code\nfound?", "decision"),
        ("unread", 0, 520, "See unreadable or\nunrecognised result"),
        ("unread_end", 0, 600, "", "end"),
        ("lookup", 2, 520, "Look up the\nenterprise code"),
        ("found", 1, 700, "Registry entry\nreturned?", "decision"),
        ("missing", 0, 700, "See not found or\nregistry unavailable"),
        ("missing_end", 0, 780, "", "end"),
        ("compare", 1, 830, "Compare code, name and\naddress with the registry"),
        ("merge", 1, 940, "", "merge"),
        ("declared", 1, 1040, "Compare the report with\nthe current declaration"),
        ("show", 0, 1040, "Review matched, partial\nor mismatched fields"),
        ("end", 0, 1120, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "request")
    a.link("request", "cached", [(560, 165)])
    a.link("cached", "read", guard=(600, 340, "no"))
    a.steps("read", "code")
    a.link("code", "unread", guard=(373, 502, "no"))
    a.steps("unread", "unread_end")
    a.link("code", "lookup", guard=(740, 502, "yes"))
    a.link("lookup", "found", [(933, 700)])
    a.link("found", "missing", guard=(373, 682, "no"))
    a.steps("missing", "missing_end")
    a.link("found", "compare", guard=(600, 765, "yes"))
    a.steps("compare", "merge")
    a.link("cached", "merge", [(1105, 280), (1105, 940)], (1060, 262, "yes"))
    a.steps("merge", "declared", "show", "end")
    a.finish("fig-3-11-activity-document-check")


def payment_activity():
    a = Activity(["Buyer", "System", "Seller"], 1100)
    for node in (
        ("start", 1, 80, "", "start"),
        ("schedule", 1, 160, "Calculate instalments\nand send reminders"),
        ("overdue", 1, 290, "Due date passed\nand unpaid?", "decision"),
        ("shipped", 1, 420, "Goods already\nshipped?", "decision"),
        ("cancel", 2, 420, "Cancel the order if no\npayment is declared"),
        ("cancel_end", 2, 500, "", "end"),
        ("restrict", 1, 550, "Block credit and new\norders; escalate later"),
        ("restrict_end", 1, 630, "", "end"),
        ("pay", 0, 720, "Transfer and submit\npayment evidence"),
        ("record", 1, 720, "Record the declared\npayment"),
        ("check", 2, 720, "Check the receiving\naccount"),
        ("received", 2, 850, "Money\nreceived?", "decision"),
        ("apply", 1, 850, "Confirm and apply\nto instalments"),
        ("apply_end", 1, 930, "", "end"),
        ("return", 2, 980, "Return the payment\nwith a reason"),
        ("return_end", 2, 1060, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "schedule", "overdue")
    a.link("overdue", "shipped", guard=(600, 355, "yes"))
    a.link("shipped", "cancel", guard=(740, 402, "no"))
    a.steps("cancel", "cancel_end")
    a.link("shipped", "restrict", guard=(600, 485, "yes"))
    a.steps("restrict", "restrict_end")
    a.link("overdue", "pay", [(187, 290)], (300, 272, "no"))
    a.steps("pay", "record", "check", "received")
    a.link("received", "apply", guard=(740, 832, "yes"))
    a.steps("apply", "apply_end")
    a.link("received", "return", guard=(973, 915, "no"))
    a.steps("return", "return_end")
    a.finish("fig-3-16-activity-payment")


def commission_activity():
    a = Activity(["Seller", "Administrator", "System"], 1080)
    for node in (
        ("start", 2, 80, "", "start"),
        ("charge", 2, 160, "Record commission when\nthe order is completed"),
        ("remind", 2, 280, "Send one reminder per\nday on days 1–7"),
        ("paid", 2, 400, "Seller\npays?", "decision"),
        ("late", 2, 530, "Unpaid from\nday 8?", "decision"),
        ("block", 1, 530, "May block new\norders with a reason"),
        ("block_end", 1, 610, "", "end"),
        ("submit", 0, 520, "Transfer and submit\ncommission evidence"),
        ("review", 1, 700, "Review the payment\nevidence"),
        ("ok", 1, 830, "Evidence\nconfirmed?", "decision"),
        ("receipt", 2, 830, "Record the receipt and\nreduce the balance"),
        ("receipt_end", 2, 910, "", "end"),
        ("reject", 1, 960, "Reject with a note"),
        ("reject_end", 1, 1040, "", "end"),
    ):
        a.add(*node)
    a.steps("start", "charge", "remind", "paid")
    a.link("paid", "submit", [(187, 400)], (560, 382, "yes"))
    a.link("paid", "late", guard=(973, 465, "no"))
    a.link("late", "block", guard=(746, 512, "yes"))
    a.steps("block", "block_end")
    a.link("late", "remind", [(1100, 530), (1100, 280)], (1080, 470, "no"))
    a.link("submit", "review", [(187, 700)])
    a.steps("review", "ok")
    a.link("ok", "receipt", guard=(746, 812, "yes"))
    a.steps("receipt", "receipt_end")
    a.link("ok", "reject", guard=(600, 895, "no"))
    a.steps("reject", "reject_end")
    a.finish("fig-3-18-activity-commission")


CLASS_TEXT_SIZE = 23


class ClassDiagram:
    def __init__(self, height, width=1120):
        self.image = Image.new("RGB", (width, height), PAPER)
        self.draw = ImageDraw.Draw(self.image)
        self.classes = {}
        self.labels = []

    def add(self, name, x, y, attributes=(), operations=(), width=328):
        # Keep the attribute and operation compartments even when their contents are empty.
        for member in (*attributes, *operations):
            width_needed = self.draw.textlength(f"+ {member}", font=font(CLASS_TEXT_SIZE))
            if width_needed > width - 22:
                raise ValueError(f"{name}: {member} does not fit in its class box")
        attribute_height = max(20, 29 * len(attributes) + 8)
        operation_height = max(20, 29 * len(operations) + 8)
        height = 45 + attribute_height + operation_height
        if not (0 <= x < x + width <= self.image.width and 0 <= y < y + height <= self.image.height):
            raise ValueError(f"{name} falls outside the figure")
        self.classes[name] = (x, y, width, height, attribute_height, attributes, operations)

    def port(self, name, side, offset=0):
        x, y, w, h, *_ = self.classes[name]
        return {
            "top": (x + w // 2 + offset, y),
            "bottom": (x + w // 2 + offset, y + h),
            "left": (x, y + h // 2 + offset),
            "right": (x + w, y + h // 2 + offset),
        }[side]

    def relate(self, first, last, counts, *, via=(), role=None, composition=False, at=None):
        start, end = self.port(*first), self.port(*last)
        points = (start, *via, end)
        self.draw.line(points, fill=INK, width=2, joint="curve")
        if composition:
            x, y = start
            angle = atan2(points[1][1] - y, points[1][0] - x)
            ux, uy = cos(angle), sin(angle)
            self.draw.polygon(
                [(x, y), (x + 10 * ux - 6 * uy, y + 10 * uy + 6 * ux),
                 (x + 20 * ux, y + 20 * uy), (x + 10 * ux + 6 * uy, y + 10 * uy - 6 * ux)],
                fill=INK,
            )
        if at:
            # Explicit multiplicity positions, one per end, for crowded routes.
            for (x, y), count in zip(at, counts):
                self.labels.append((x, y, count))
            if role:
                self.labels.append(role)
            return
        for (x, y), port, count, first_end in ((start, first, counts[0], True), (end, last, counts[1], False)):
            dx, dy = {"top": (24, -16), "bottom": (24, 15),
                      "left": (-24, -15), "right": (24, -15)}[port[1]]
            if abs(start[0] - end[0]) < 114 and port[1] in {"left", "right"} and not first_end:
                dy = 16
            self.labels.append((x + dx, y + dy, count))
        if role:
            self.labels.append(role)

    def depends(self, first, last, *, via=()):
        points = (self.port(*first), *via, self.port(*last))
        for (x, y), (ex, ey) in zip(points, points[1:]):
            dx, dy = ex - x, ey - y
            length = (dx ** 2 + dy ** 2) ** .5
            for start in range(0, int(length), 13):
                end = min(start + 7, length)
                self.draw.line(
                    (x + dx * start / length, y + dy * start / length,
                     x + dx * end / length, y + dy * end / length),
                    fill=INK, width=2,
                )
        (x0, y0), (x, y) = points[-2:]
        angle = atan2(y - y0, x - x0)
        for direction in (-.55, .55):
            self.draw.line((x, y, x - 16 * cos(angle + direction), y - 16 * sin(angle + direction)),
                           fill=INK, width=2)

    def finish(self, name):
        for class_name, (x, y, w, h, attribute_height, attrs, operations) in self.classes.items():
            self.draw.rectangle((x, y, x + w, y + h), fill=PAPER, outline=INK, width=2)
            label(self.draw, (x + w / 2, y + 23), class_name, 25, bold=True)
            for rule in (y + 45, y + 45 + attribute_height):
                self.draw.line((x, rule, x + w, rule), fill=INK, width=2)
            for top, members in ((y + 45, attrs), (y + 45 + attribute_height, operations)):
                for index, member in enumerate(members):
                    self.draw.text((x + 11, top + 7 + index * 29), f"+ {member}", font=font(CLASS_TEXT_SIZE), fill=INK)
        for x, y, text in self.labels:
            annotation(self.draw, x, y, text, 21)
        save(self.image, name)


def domain_overview():
    """Figure 3.19: analysis-level overview of the core domain classes.

    Attributes come from the entity classes. Operations name the business
    responsibilities that the services carry out on each class (Section 3.4.1).
    """
    d = ClassDiagram(1830, 1770)
    c0, c1, c2, c3 = 30, 470, 910, 1350
    w = 360
    # Row A
    d.add("SourcingRequest", c0, 40,
          ("Id: Guid", "ProductName: string", "CategoryCode: string", "Quantity: decimal",
           "Unit: string", "Destination: string", "NeededOn: DateOnly?", "ClosedAt: DateTimeOffset?"),
          ("open()", "close()", "createRfqDraft(proposal)"), width=w)
    d.add("ApplicationUser", c1, 40,
          ("Id: Guid", "Email: string", "DisplayName: string", "CompanyName: string?",
           "BusinessSuspended: bool"),
          ("register()", "signIn()", "resetPassword()"), width=w)
    d.add("Rfq", c2, 40,
          ("Id: Guid", "Number: string", "Subject: string", "Revision: int", "Status: string",
           "SubmittedAt: DateTimeOffset?"),
          ("submit()", "respond()", "decline()", "close()"), width=w)
    d.add("MarketplaceCommissionAccount", c3, 40,
          ("OrderId: Guid", "Rate: decimal", "CollectedBase: decimal", "Charge: decimal",
           "UpdatedAt: DateTimeOffset"),
          ("sync()", "recordReceipt(amount)"), width=412)
    # Row B
    d.add("SourcingProposal", c0, 530, ("Id: Guid", "Note: string", "CreatedAt: DateTimeOffset"),
          ("send()",), width=w)
    d.add("SellerProfile", c1, 530,
          ("Id: Guid", "DisplayName: string", "SellerType: SellerType", "Province: string",
           "TrustLevel: int", "VerificationScope: string?", "Status: SellerProfileStatus"),
          ("publishStorefront()", "recalculateTrust()", "buildTrustReport()"), width=w)
    d.add("SalesDocument", c2, 530,
          ("Id: Guid", "Number: string", "Kind: string", "State: string", "Revision: int",
           "Currency: string", "Total: decimal", "ValidUntil: DateTimeOffset?", "ShipByOn: DateOnly?",
           "CompletedAt: DateTimeOffset?"),
          ("publish()", "placeOrder()", "confirmOrder(shipBy)", "proposeChange()",
           "acknowledgeDelivery()", "finalize()"), width=w)
    d.add("SalesLine", c3, 530,
          ("Position: int", "Name: string", "Unit: string", "Quantity: decimal", "UnitPrice: decimal",
           "AcceptedQuantity: decimal", "RejectedQuantity: decimal", "Total: decimal"), width=w)
    # Row C
    d.add("L3Application", c0, 1180,
          ("Id: Guid", "Revision: int", "State: string", "SnapshotHash: string",
           "ValidUntil: DateTimeOffset?"),
          ("submit()", "claim()", "review()", "approve(validUntil)", "revise()"), width=w)
    d.add("VerificationCase", c1, 1180,
          ("Id: Guid", "RequestedLevel: int", "Status: string", "PolicyVersion: string",
           "CreatedAt: DateTimeOffset", "ValidUntil: DateTimeOffset?"),
          ("approve(reason)", "requestChanges(reason)", "reject(reason)", "revoke(reason)"), width=w)
    d.add("Product", c2, 1180,
          ("Id: Guid", "NameVi: string", "CategoryCode: string", "Unit: string",
           "ReferencePrice: decimal?", "MinQuantity: decimal", "MonthlyCapacity: decimal?",
           "Status: ProductStatus"),
          ("publish()", "unpublish()"), width=w)
    d.add("SalesCase", c3, 1180,
          ("Id: Guid", "State: string", "Reason: string", "Resolution: string",
           "ProposedByBuyer: bool", "ResolvedAt: DateTimeOffset?"),
          ("proposeSettlement()", "acceptSettlement()"), width=w)
    # Row D
    d.add("SupplierCategory", c2, 1610,
          ("Code: string", "NameVi: string", "NameEn: string", "SortOrder: int"), width=w)

    # Buyer associations
    d.relate(("ApplicationUser", "left"), ("SourcingRequest", "right", -44), ("1", "0..*"),
             at=((452, 170), (412, 170)), role=(430, 204, "Buyer"))
    d.relate(("ApplicationUser", "right"), ("Rfq", "left", -29), ("1", "0..*"),
             at=((848, 170), (888, 170)), role=(870, 204, "Buyer"))
    d.relate(("ApplicationUser", "bottom"), ("SellerProfile", "top"), ("1", "0..1"),
             at=((668, 352), (676, 512)), role=(612, 431, "owns"))
    # Sourcing
    d.relate(("SourcingRequest", "bottom"), ("SourcingProposal", "top"), ("1", "0..*"),
             at=((228, 438), (236, 512)), role=(152, 475, "receives"))
    d.relate(("SellerProfile", "left", -87), ("SourcingProposal", "right"), ("1", "0..*"),
             at=((452, 602), (414, 602)))
    # RFQ and sales documents
    d.relate(("SellerProfile", "right", -100), ("Rfq", "bottom", -100), ("1", "0..*"),
             via=((870, 605), (870, 470), (990, 470)), at=((850, 589), (1015, 410)),
             role=(930, 454, "receives"))
    d.relate(("Rfq", "bottom"), ("SalesDocument", "top"), ("1", "0..*"),
             at=((1108, 410), (1116, 512)), role=(1150, 440, "underlies"))
    d.relate(("SalesDocument", "top", 100), ("MarketplaceCommissionAccount", "bottom"), ("1", "0..1"),
             via=((1190, 470), (1556, 470)), at=((1208, 512), (1583, 322)),
             role=(1370, 454, "charges"))
    d.relate(("SalesDocument", "right"), ("SalesLine", "left", 110), ("1", "0..*"),
             composition=True, at=((1304, 776), (1328, 808)))
    d.relate(("SalesDocument", "left", 200), ("SalesDocument", "bottom", -120), ("0..1", "0..*"),
             via=((880, 992), (880, 1080), (970, 1080)), at=((893, 976), (995, 1072)),
             role=(840, 1080, "source"))
    d.relate(("SalesDocument", "bottom", 120), ("SalesCase", "top"), ("1", "0..*"),
             via=((1210, 1110), (1530, 1110)), at=((1228, 1072), (1555, 1162)),
             role=(1370, 1094, "order"))
    # Seller evidence and catalogue
    d.relate(("SellerProfile", "bottom"), ("VerificationCase", "top"), ("1", "0..*"),
             at=((668, 898), (676, 1162)))
    d.relate(("SellerProfile", "bottom", -110), ("L3Application", "top"), ("1", "0..*"),
             via=((540, 1130), (210, 1130)), at=((558, 898), (236, 1162)))
    d.relate(("SellerProfile", "bottom", 110), ("Product", "top", -100), ("1", "0..*"),
             via=((760, 1110), (990, 1110)), at=((778, 898), (1015, 1162)),
             role=(875, 1126, "lists"))
    d.relate(("L3Application", "bottom"), ("VerificationCase", "bottom"), ("0..*", "0..3"),
             via=((210, 1570), (650, 1570)), at=((236, 1550), (676, 1550)),
             role=(430, 1588, "L1/L2 basis, L3 grant"))
    d.relate(("Product", "bottom"), ("SupplierCategory", "top"), ("0..*", "1"),
             at=((1116, 1550), (1108, 1592)), role=(1040, 1570, "category"))
    d.finish("fig-3-19-class-domain")


def render_classes():
    domain_overview()

    d = ClassDiagram(835)
    d.add("SupplierService", 18, 24, operations=("SearchAsync(…)", "TrustReportAsync(…)"))
    d.add("SellerProfile", 401, 24, ("DisplayName: string", "Status: SellerProfileStatus", "TrustLevel: int"))
    d.add("SellerCategory", 18, 359, ("CategoryCode: string",))
    d.add("Product", 401, 365, ("NameVi: string", "MinQuantity: decimal", "MonthlyCapacity: decimal?"))
    d.add("SellerMarket", 785, 359, ("MarketCode: string",))
    d.add("SupplierCategory", 18, 690, ("Code: string", "NameEn: string"))
    d.add("SupplierMarket", 785, 690, ("Code: string", "NameEn: string"))
    d.depends(("SupplierService", "right"), ("SellerProfile", "left", -14))
    d.relate(("SellerProfile", "bottom", -110), ("SellerCategory", "top"), ("1", "0..*"),
             via=((455, 231), (182, 231)))
    d.relate(("SellerProfile", "bottom"), ("Product", "top"), ("1", "0..*"),
             role=(607, 272, "lists"))
    d.relate(("SellerProfile", "right"), ("SellerMarket", "top"), ("1", "0..*"),
             via=((944, 103),))
    d.relate(("SellerCategory", "bottom"), ("SupplierCategory", "top"), ("0..*", "1"))
    d.relate(("SellerMarket", "bottom"), ("SupplierMarket", "top"), ("0..*", "1"))
    d.relate(("Product", "bottom"), ("SupplierCategory", "right"), ("0..*", "1"),
             via=((565, 755),), role=(468, 728, "category"))
    d.finish("fig-3-20-class-catalogue")

    d = ClassDiagram(858)
    d.add("OnboardingService", 18, 20, operations=("CompleteAsync(…)", "ReviewAsync(…)"))
    d.add("SellerProfile", 400, 20, ("TrustLevel: int", "VerificationScope: string?"))
    d.add("L3Service", 785, 20, operations=("ActAsync(…)",))
    d.add("VerificationCase", 35, 313, ("RequestedLevel: int", "Status: string", "ValidUntil: DateTimeOffset?"))
    d.add("L3Application", 765, 313, ("State: string", "Revision: int", "ValidUntil: DateTimeOffset?"))
    d.add("VerificationDecision", 18, 689, ("Action: string", "Reason: string"))
    d.add("L3Event", 400, 689, ("Action: string", "CreatedAt: DateTimeOffset"))
    d.add("L3Evidence", 785, 689, ("Kind: string", "Sha256: string"))
    d.depends(("OnboardingService", "bottom", -70), ("VerificationCase", "top", -87))
    d.depends(("L3Service", "bottom", 75), ("L3Application", "top", 95))
    d.relate(("SellerProfile", "bottom", -67), ("VerificationCase", "top", 50), ("1", "0..*"),
             via=((492, 237), (244, 237)))
    d.relate(("SellerProfile", "bottom", 67), ("L3Application", "top", -45), ("1", "0..*"),
             via=((626, 237), (879, 237)))
    for offset, role in ((-42, "L1 basis"), (0, "L2 basis"), (42, "L3 grant")):
        y = d.port("L3Application", "left", offset)[1] - 14
        d.relate(("L3Application", "left", offset), ("VerificationCase", "right", offset), ("0..*", "0..1"),
                 role=(555, y, role))
    d.relate(("VerificationCase", "bottom"), ("VerificationDecision", "top"), ("1", "0..*"),
             via=((194, 590), (177, 590)))
    d.relate(("L3Application", "bottom", -72), ("L3Event", "top"), ("1", "0..*"),
             via=((852, 585), (559, 585)))
    d.relate(("L3Application", "bottom", 20), ("L3Evidence", "top"), ("1", "0..*"))
    d.finish("fig-3-21-class-verification")

    d = ClassDiagram(920)
    d.add("RfqSnapshot", 18, 40, ("Revision: int",))
    d.add("Rfq", 400, 24, ("Status: string", "Revision: int"))
    d.add("SalesService", 785, 24, operations=("ActAsync(…)", "OrderChangeAsync(…)"))
    d.add("SalesDocument", 400, 352, ("Kind: string", "State: string", "Revision: int"))
    d.add("SalesLine", 785, 352, ("Quantity: decimal", "UnitPrice: decimal", "AcceptedQuantity: decimal"))
    d.add("SalesEvent", 18, 368, ("Action: string", "CreatedAt: DateTimeOffset"))
    d.add("SalesCase", 18, 749, ("State: string", "Resolution: string"))
    d.add("SalesHold", 785, 749, ("Active: bool", "Reason: string"))
    d.relate(("Rfq", "left"), ("RfqSnapshot", "right"), ("1", "0..*"))
    d.relate(("Rfq", "bottom"), ("SalesDocument", "top"), ("1", "0..*"),
             role=(512, 248, "underlies"))
    d.depends(("SalesService", "bottom", -72), ("SalesDocument", "top", 85),
              via=((877, 210), (649, 210)))
    d.relate(("SalesDocument", "left"), ("SalesEvent", "right"), ("1", "0..*"))
    d.relate(("SalesDocument", "right"), ("SalesLine", "left"), ("1", "0..*"), composition=True)
    d.relate(("SalesDocument", "bottom", -67), ("SalesCase", "top"), ("1", "0..*"),
             via=((492, 654), (177, 654)), role=(324, 638, "order"))
    d.relate(("SalesDocument", "bottom", 67), ("SalesHold", "top"), ("1", "0..*"),
             via=((626, 654), (944, 654)))
    d.relate(("SalesCase", "right"), ("SalesHold", "left"), ("0..1", "0..*"),
             role=(560, 800, "case hold"))
    # A source is another document. Route the self-association below the class's left half.
    d.relate(("SalesDocument", "left", 62), ("SalesDocument", "bottom", -118), ("0..1", "0..*"),
             via=((359, 492), (359, 580), (441, 580)), role=(398, 608, "source"))
    d.finish("fig-3-22-class-trade")

    d = ClassDiagram(884)
    d.add("TradeService", 343, 20,
          operations=("MatchAsync(…)", "OpenSourcingAsync(…)", "SendSourcingProposalAsync(…)",
                      "CreateSourcingRfqDraftAsync(…)"),
          width=442)
    d.add("ApplicationUser", 18, 270, ("DisplayName: string",))
    d.add("SellerProfile", 785, 270, ("DisplayName: string",))
    d.add("SourcingRequest", 18, 585, ("ProductName: string", "Quantity: decimal", "Destination: string", "ClosedAt: DateTimeOffset?"))
    d.add("SourcingProposal", 785, 585, ("Note: string", "CreatedAt: DateTimeOffset"))
    d.add("Rfq", 400, 256, ("Subject: string", "Status: string"))
    d.depends(("TradeService", "bottom"), ("Rfq", "top"))
    d.relate(("ApplicationUser", "bottom"), ("SourcingRequest", "top"), ("1", "0..*"),
             role=(219, 437, "Buyer"))
    d.relate(("SellerProfile", "bottom"), ("SourcingProposal", "top"), ("1", "0..*"),
             role=(1004, 437, "responds"))
    d.relate(("SourcingRequest", "right", -15), ("SourcingProposal", "left", 14), ("1", "0..*"),
             role=(559, 630, "receives proposals"))
    d.relate(("ApplicationUser", "right"), ("Rfq", "left"), ("1", "0..*"))
    d.relate(("SellerProfile", "left"), ("Rfq", "right"), ("1", "0..*"))
    d.finish("fig-3-23-class-sourcing")

    d = ClassDiagram(864)
    d.add("ApplicationUser", 400, 24, ("DisplayName: string",))
    d.add("SellerProfile", 18, 332, ("DisplayName: string", "Status: SellerProfileStatus"))
    d.add("SalesTeamMember", 785, 332, ("Role: string", "Accepted: bool", "Active: bool"))
    d.add("SalesDocument", 400, 650, ("Kind: string", "State: string", "Revision: int"))
    d.add("SalesService", 785, 665, operations=("TeamAsync(…)", "InviteAsync(…)", "RevokeAsync(…)"))
    d.relate(("ApplicationUser", "left"), ("SellerProfile", "top"), ("1", "0..1"),
             via=((177, 75),), role=(226, 202, "owner"))
    d.relate(("ApplicationUser", "right", -20), ("SalesTeamMember", "top", -72), ("1", "0..*"),
             via=((872, 55),), role=(811, 180, "Seller owner"))
    d.relate(("ApplicationUser", "right", 20), ("SalesTeamMember", "top", 65), ("1", "0..*"),
             via=((1009, 95),), role=(1057, 203, "member"))
    d.relate(("ApplicationUser", "bottom", -67), ("SalesDocument", "top", -67), ("1", "0..*"),
             role=(447, 286, "Buyer"))
    d.relate(("ApplicationUser", "bottom", 67), ("SalesDocument", "top", 67), ("1", "0..*"),
             role=(695, 286, "Seller account"))
    d.relate(("SellerProfile", "bottom"), ("SalesDocument", "left"), ("1", "0..*"),
             via=((177, 730),), role=(284, 711, "Seller profile"))
    d.depends(("SalesService", "top"), ("SalesTeamMember", "bottom"))
    d.finish("fig-3-24-class-authority")



if __name__ == "__main__":
    render_use_cases()
    registration_activity()
    onboarding_activity()
    document_check_activity()
    l3_activity()
    matching_activity()
    order_activity()
    fulfilment_activity()
    amendment_activity()
    payment_activity()
    commission_activity()
    render_classes()
