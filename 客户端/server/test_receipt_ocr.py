import unittest

from receipt_ocr import TextLine, check_receipt


def line(text, *, x=0, y=0, width=120, score=.99):
    return TextLine(text, score, (x, y, x + width, y + 20))


class ReceiptRulesTest(unittest.TestCase):
    merchant = line("收款方：广州佳美展览有限公司")
    aliases = ("广州佳美展览有限公司",)

    def check(self, *lines, amount=50000):
        return check_receipt([self.merchant, *lines], amount, self.aliases)

    def test_actual_amount_exact_match(self):
        result = self.check(line("实付金额：¥500.00"))
        self.assertEqual((result.status, result.amountFen), ("approved", 50000))
        self.assertEqual(self.check(line("实付金额：￥1,500.01"), amount=150001).status, "approved")

    def test_original_price_does_not_override_actual_amount(self):
        result = self.check(line("原价 ¥500.00"), line("实付金额 ¥499.99"))
        self.assertEqual((result.code, result.amountFen), ("AMOUNT_MISMATCH", 49999))

    def test_nearby_split_label_and_amount(self):
        result = self.check(line("实付金额", y=30), line("500.00", x=135, y=31))
        self.assertEqual(result.status, "approved")

    def test_conflict_missing_and_unreadable(self):
        self.assertEqual(self.check(line("实付金额 500"), line("支付金额 600")).code, "AMOUNT_AMBIGUOUS")
        self.assertEqual(self.check(line("订单编号 50000"), line("原价 500")).code, "AMOUNT_NOT_FOUND")
        self.assertEqual(self.check(line("实付金额 500", score=.4)).code, "AMOUNT_NOT_FOUND")
        self.assertEqual(self.check(line("实付金额 500.009")).code, "AMOUNT_NOT_FOUND")
        self.assertEqual(self.check(line("实付金额 -500.00")).code, "AMOUNT_NOT_FOUND")
        self.assertEqual(self.check(line("实付金额 500.00 600.00")).code, "AMOUNT_AMBIGUOUS")
        self.assertEqual(self.check(line("退款金额 500.00")).code, "AMOUNT_NOT_FOUND")

    def test_amount_threshold_and_wrong_merchant(self):
        self.assertEqual(self.check(line("实付金额 499.99"), amount=49999).code, "AMOUNT_TOO_LOW")
        result = check_receipt([line("收款方：另一家公司"), line("实付金额 500")], 50000, self.aliases)
        self.assertEqual(result.code, "MERCHANT_MISMATCH")


if __name__ == "__main__":
    unittest.main()
